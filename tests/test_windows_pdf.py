import sys
import tempfile
import types
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from app.platforms.windows.pdf import export_pdf


class LoadedEvent:
    def wait(self, timeout=None):
        return True


class FakeTask:
    def Wait(self, timeout):
        return True

    def GetAwaiter(self):
        return self

    def GetResult(self):
        return True


class WindowsPdfTests(unittest.TestCase):

    def test_invalid_html_returns_error(self):
        api = Mock()
        api._error.side_effect = lambda exc: {"ok": False, "error": str(exc)}

        result = export_pdf(api, " ")

        self.assertFalse(result["ok"])
        api._create_file_dialog.assert_not_called()

    def test_cancelled_dialog_does_not_create_window(self):
        api = Mock()
        api._dialog_path.return_value = None
        api._success.side_effect = lambda **kw: {"ok": True, **kw}

        result = export_pdf(api, "<html>Test</html>")

        self.assertTrue(result["ok"])
        self.assertTrue(result["cancelled"])

    def test_print_creates_pdf_and_closes_hidden_window(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "test.pdf"
            settings = SimpleNamespace()

            def print_pdf(path, options):
                Path(path).write_bytes(b"%PDF-1.4\nTest\n%%EOF")
                return FakeTask()

            core = SimpleNamespace(
                Environment=SimpleNamespace(
                    CreatePrintSettings=lambda: settings
                ),
                PrintToPdfAsync=Mock(side_effect=print_pdf),
            )
            ui_thread = {"active": False, "checked": False}

            def invoke_action(action):
                ui_thread["active"] = True
                try:
                    action()
                finally:
                    ui_thread["active"] = False

            invoke = Mock(side_effect=invoke_action)

            class FakeBrowser:
                InvokeRequired = True

                @property
                def CoreWebView2(self):
                    if not ui_thread["active"]:
                        raise AssertionError(
                            "CoreWebView2 odczytany poza wątkiem UI"
                        )
                    ui_thread["checked"] = True
                    return core

                def Invoke(self, action):
                    return invoke(action)

            browser = FakeBrowser()
            window = SimpleNamespace(
                native=SimpleNamespace(webview=browser),
                events=SimpleNamespace(loaded=LoadedEvent()),
                destroy=Mock(),
            )

            webview = types.ModuleType("webview")
            webview.create_window = Mock(return_value=window)

            system = types.ModuleType("System")
            system.Action = lambda callback: callback

            microsoft = types.ModuleType("Microsoft")
            microsoft.__path__ = []
            web = types.ModuleType("Microsoft.Web")
            web.__path__ = []
            webview2 = types.ModuleType("Microsoft.Web.WebView2")
            webview2.__path__ = []
            core_module = types.ModuleType("Microsoft.Web.WebView2.Core")
            core_module.CoreWebView2PrintMediaSize = SimpleNamespace(
                Custom="Custom"
            )
            core_module.CoreWebView2PrintOrientation = SimpleNamespace(
                Landscape="Landscape"
            )

            modules = {
                "webview": webview,
                "System": system,
                "Microsoft": microsoft,
                "Microsoft.Web": web,
                "Microsoft.Web.WebView2": webview2,
                "Microsoft.Web.WebView2.Core": core_module,
            }

            api = Mock()
            api._project_folder = Path(folder)
            api._dialog_path.return_value = str(target)
            api._create_file_dialog.return_value = str(target)
            api._success.side_effect = lambda **kw: {"ok": True, **kw}

            with patch.dict(sys.modules, modules):
                result = export_pdf(
                    api, "<html>Test</html>", "test", 1200
                )

            self.assertTrue(result["ok"], result)
            self.assertEqual(result["path"], str(target.resolve()))
            self.assertTrue(target.is_file())
            self.assertGreater(target.stat().st_size, 0)
            self.assertEqual(settings.MediaSize, "Custom")
            self.assertEqual(settings.Orientation, "Landscape")
            self.assertAlmostEqual(settings.PageWidth, 11.692913)
            self.assertAlmostEqual(settings.PageHeight, 8.267717)
            self.assertAlmostEqual(settings.MarginLeft, 0.333333)
            self.assertTrue(settings.ShouldPrintBackgrounds)
            webview.create_window.assert_called_once()
            core.PrintToPdfAsync.assert_called_once()
            invoke.assert_called_once()
            self.assertTrue(ui_thread["checked"])
            window.destroy.assert_called_once()


if __name__ == "__main__":
    unittest.main()
