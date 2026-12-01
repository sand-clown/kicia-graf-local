import unittest
from unittest.mock import Mock, patch

from app.platforms.pdf import export_pdf


class PlatformPdfTests(unittest.TestCase):

    @patch("app.platforms.linux.pdf.export_pdf")
    @patch("app.platforms.pdf.sys.platform", "linux")
    def test_linux_uses_linux_backend(self, backend):
        api = Mock()
        backend.return_value = {"ok": True}

        result = export_pdf(api, "<html>Test</html>", "test.pdf", 1200)

        self.assertEqual(result, {"ok": True})
        backend.assert_called_once_with(
            api, "<html>Test</html>", "test.pdf", 1200
        )

    @patch("app.platforms.windows.pdf.export_pdf")
    @patch("app.platforms.pdf.sys.platform", "win32")
    def test_windows_uses_windows_backend(self, backend):
        api = Mock()
        backend.return_value = {"ok": True}

        result = export_pdf(api, "<html>Test</html>", "test.pdf", 1200)

        self.assertEqual(result, {"ok": True})
        backend.assert_called_once_with(
            api, "<html>Test</html>", "test.pdf", 1200
        )

    @patch("app.platforms.pdf.sys.platform", "unknown")
    def test_unknown_platform_returns_error(self):
        api = Mock()
        api._error.return_value = {"ok": False}

        result = export_pdf(api, "<html>Test</html>")

        self.assertEqual(result, {"ok": False})
        api._error.assert_called_once()


if __name__ == "__main__":
    unittest.main()
