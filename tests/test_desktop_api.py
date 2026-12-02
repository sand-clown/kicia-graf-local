import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import webview

from app.desktop_api import DesktopAPI
from app.json_storage import new_project, save_project
from app.session import ProjectSession


class FakeWindow:
    def __init__(self, results=None):
        self.results = list(results or [])
        self.calls = []

    def create_file_dialog(self, dialog_type, **kwargs):
        self.calls.append((dialog_type, kwargs))
        if not self.results:
            return None
        return self.results.pop(0)


def project_with_module(name="Test"):
    project = new_project(name)
    project["modules"] = [{"id": 1, "title": "Moduł"}]
    return project


class DesktopAPITests(unittest.TestCase):

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.directory = Path(self.temp.name)
        self.window = FakeWindow()
        self.session = ProjectSession()
        self.settings_path = self.directory / "settings.json"
        self.projects_dir = self.directory / "projects"
        self.api = DesktopAPI(
            session=self.session,
            window=self.window,
            settings_path=self.settings_path,
            default_projects_dir=self.projects_dir,
        )

    def tearDown(self):
        self.temp.cleanup()

    def create_file(self, name="source.kic"):
        path = self.directory / name
        save_project(path, project_with_module())
        return path

    def test_ui_settings_are_saved_and_restored(self):
        result = self.api.set_ui_setting("kiciagraf_font", 18)
        self.assertTrue(result["ok"])

        restored = DesktopAPI(
            session=ProjectSession(),
            window=FakeWindow(),
            settings_path=self.settings_path,
            default_projects_dir=self.projects_dir,
        )

        settings = restored.get_ui_settings()
        self.assertTrue(settings["ok"])
        self.assertEqual(settings["settings"]["kiciagraf_font"], 18)

    def test_ui_language_is_saved_and_restored(self):
        result = self.api.set_ui_setting("kiciagraf_language", "en")
        self.assertTrue(result["ok"])

        restored = DesktopAPI(
            session=ProjectSession(),
            window=FakeWindow(),
            settings_path=self.settings_path,
            default_projects_dir=self.projects_dir,
        )

        settings = restored.get_ui_settings()
        self.assertTrue(settings["ok"])
        self.assertEqual(settings["settings"]["kiciagraf_language"], "en")

    def test_ui_language_rejects_unsupported_code(self):
        result = self.api.set_ui_setting("kiciagraf_language", "xyz")
        self.assertFalse(result["ok"])
        self.assertFalse(self.settings_path.exists())

    def test_get_translation_returns_polish_dictionary(self):
        result = self.api.get_translation("pl")

        self.assertTrue(result["ok"])
        self.assertEqual(result["language"], "pl")
        self.assertEqual(result["translations"]["menu"]["about"], "O programie")

    def test_get_translation_returns_english_dictionary(self):
        result = self.api.get_translation("en")

        self.assertTrue(result["ok"])
        self.assertEqual(result["language"], "en")
        self.assertEqual(result["translations"]["menu"]["about"], "About")

    def test_get_translation_rejects_unsupported_language(self):
        result = self.api.get_translation("xyz")

        self.assertFalse(result["ok"])
        self.assertIn("error", result)

    def test_ui_settings_preserve_project_folder(self):
        self.api.set_ui_setting("kiciagraf_labels", "compact")

        selected_folder = self.directory / "other-projects"
        selected_folder.mkdir()
        self.window.results = [[str(selected_folder)]]

        result = self.api.choose_project_folder()

        self.assertTrue(result["ok"])
        settings = json.loads(self.settings_path.read_text(encoding="utf-8"))
        self.assertEqual(settings["kiciagraf_labels"], "compact")
        self.assertEqual(settings["project_folder"], str(selected_folder.resolve()))

    def test_get_ui_settings_returns_only_allowed_keys(self):
        self.settings_path.write_text(
            json.dumps({
                "project_folder": str(self.projects_dir),
                "kiciagraf_font": 16,
                "kiciagraf_token": "secret",
                "fb_token": "secret",
            }),
            encoding="utf-8",
        )

        result = self.api.get_ui_settings()

        self.assertTrue(result["ok"])
        self.assertEqual(result["settings"], {"kiciagraf_font": 16})
        self.assertNotIn("kiciagraf_token", result["settings"])
        self.assertNotIn("fb_token", result["settings"])

    def test_set_ui_setting_rejects_unauthorized_keys_and_values(self):
        result = self.api.set_ui_setting("kiciagraf_token", "secret")
        self.assertFalse(result["ok"])

        result = self.api.set_ui_setting("kiciagraf_font", {"size": 18})
        self.assertFalse(result["ok"])
        self.assertFalse(self.settings_path.exists())

    def test_project_folder_is_created_and_lists_only_kic_files(self):
        self.projects_dir.mkdir(parents=True, exist_ok=True)
        (self.projects_dir / "Alpha.kic").write_text("{}", encoding="utf-8")
        (self.projects_dir / "beta.KIC").write_text("{}", encoding="utf-8")
        (self.projects_dir / "old.json").write_text("{}", encoding="utf-8")
        (self.projects_dir / "archive.zip").write_text("{}", encoding="utf-8")
        (self.projects_dir / "subfolder.kic").mkdir()

        result = self.api.get_project_files()

        self.assertTrue(result["ok"])
        self.assertEqual(result["folder"], str(self.projects_dir.resolve()))
        self.assertEqual(
            [item["filename"] for item in result["projects"]],
            ["Alpha.kic"],
        )

    def test_choose_project_folder_and_persist_setting(self):
        selected_folder = self.directory / "other-projects"
        selected_folder.mkdir()
        (selected_folder / "Wybrany.kic").write_text("{}", encoding="utf-8")
        self.window.results = [[str(selected_folder)]]

        result = self.api.choose_project_folder()

        self.assertTrue(result["ok"])
        self.assertEqual(result["folder"], str(selected_folder.resolve()))
        self.assertEqual(
            [item["filename"] for item in result["projects"]],
            ["Wybrany.kic"],
        )
        self.assertTrue(self.settings_path.is_file())
        settings = json.loads(self.settings_path.read_text(encoding="utf-8"))
        self.assertEqual(settings["project_folder"], str(selected_folder.resolve()))
        self.assertEqual(self.window.calls[0][0], webview.FOLDER_DIALOG)
        self.assertEqual(
            self.window.calls[0][1]["directory"],
            str(self.projects_dir.resolve()),
        )

        restored = DesktopAPI(
            session=ProjectSession(),
            window=FakeWindow(),
            settings_path=self.settings_path,
            default_projects_dir=self.projects_dir,
        )
        self.assertEqual(
            restored.get_project_files()["folder"],
            str(selected_folder.resolve()),
        )

    def test_choose_project_folder_cancelled_keeps_current_folder(self):
        self.window.results = [None]

        result = self.api.choose_project_folder()

        self.assertTrue(result["ok"])
        self.assertTrue(result["cancelled"])
        self.assertEqual(result["folder"], str(self.projects_dir.resolve()))
        self.assertFalse(self.settings_path.exists())

    def test_open_and_save_dialogs_start_in_project_folder(self):
        self.window.results = [None, None]

        self.api.choose_open_file()
        self.api.create_new_project("Dialog test")
        self.api.save_as_dialog()

        self.assertEqual(
            self.window.calls[0][1]["directory"],
            str(self.projects_dir.resolve()),
        )
        self.assertEqual(
            self.window.calls[1][1]["directory"],
            str(self.projects_dir.resolve()),
        )

    def test_empty_session_status(self):
        result = self.api.get_status()

        self.assertTrue(result["ok"])
        self.assertFalse(result["session"]["open"])
        self.assertIsNone(result["session"]["project"])
        self.assertIn("revision", result["session"])

    def test_create_new_project(self):
        result = self.api.create_new_project("Nowy test")

        self.assertTrue(result["ok"])
        self.assertTrue(result["session"]["open"])
        self.assertEqual(
            result["session"]["project"]["project"]["name"],
            "Nowy test",
        )

    def test_choose_attachment_file_returns_base64_metadata(self):
        path = self.directory / "obraz.jpg"
        path.write_bytes(b"abc")
        self.window.results = [[str(path)]]

        result = self.api.choose_attachment_file()

        self.assertTrue(result["ok"])
        self.assertEqual(result["file"]["filename"], "obraz.jpg")
        self.assertEqual(result["file"]["content"], "YWJj")
        self.assertEqual(result["file"]["encoding"], "base64")
        self.assertEqual(result["file"]["mime_type"], "image/jpeg")
        self.assertEqual(result["file"]["size"], 3)
        self.assertEqual(self.window.calls[0][0], webview.OPEN_DIALOG)
        self.assertFalse(self.window.calls[0][1]["allow_multiple"])

    def test_choose_attachment_file_cancelled(self):
        self.window.results = [None]
        result = self.api.choose_attachment_file()
        self.assertEqual(result, {"ok": True, "cancelled": True})

    def test_choose_attachment_file_rejects_files_over_2mb(self):
        path = self.directory / "duzy.pdf"
        path.write_bytes(b"x" * (2 * 1024 * 1024 + 1))
        self.window.results = [[str(path)]]
        result = self.api.choose_attachment_file()
        self.assertFalse(result["ok"])
        self.assertIn("2 MB", result["error"])

    def test_save_attachment_base64_preserves_bytes_and_filename(self):
        target = self.directory / "obraz oryginalny.png"
        self.window.results = [[str(target)]]

        result = self.api.save_attachment(
            "obraz oryginalny.png", "AAEC/w==", "base64"
        )

        self.assertTrue(result["ok"])
        self.assertEqual(target.read_bytes(), b"\x00\x01\x02\xff")
        self.assertEqual(
            self.window.calls[0][1]["save_filename"],
            "obraz oryginalny.png",
        )
        self.assertEqual(self.window.calls[0][0], webview.SAVE_DIALOG)

    def test_save_attachment_utf8(self):
        target = self.directory / "notatka.txt"
        self.window.results = [[str(target)]]

        result = self.api.save_attachment(
            "notatka.txt", "Zażółć gęślą jaźń", "utf-8"
        )

        self.assertTrue(result["ok"])
        self.assertEqual(
            target.read_bytes(),
            "Zażółć gęślą jaźń".encode("utf-8"),
        )

    def test_save_attachment_cancelled(self):
        self.window.results = [None]
        result = self.api.save_attachment("plik.bin", "YWJj", "base64")
        self.assertEqual(result, {"ok": True, "cancelled": True})

    def test_save_attachment_rejects_invalid_base64(self):
        result = self.api.save_attachment(
            "plik.bin", "%%%invalid%%%", "base64"
        )
        self.assertFalse(result["ok"])
        self.assertIn("Base64", result["error"])

    def test_save_attachment_rejects_unknown_encoding(self):
        result = self.api.save_attachment("plik.bin", "abc", "unknown")
        self.assertFalse(result["ok"])
        self.assertIn("kodowanie", result["error"])

    def test_save_attachment_reports_write_error(self):
        target = self.directory / "plik.bin"
        self.window.results = [[str(target)]]

        with patch.object(
            Path, "write_bytes", side_effect=OSError("Brak miejsca")
        ):
            result = self.api.save_attachment("plik.bin", "YWJj", "base64")

        self.assertFalse(result["ok"])
        self.assertIn("Brak miejsca", result["error"])

    def test_choose_open_file(self):
        path = self.directory / "wybrany.kic"
        self.window.results = [[str(path)]]

        result = self.api.choose_open_file()

        self.assertTrue(result["ok"])
        self.assertEqual(result["path"], str(path))
        self.assertEqual(self.window.calls[0][0], webview.OPEN_DIALOG)
        self.assertFalse(self.window.calls[0][1]["allow_multiple"])
        self.assertEqual(
            self.window.calls[0][1]["file_types"],
            ("Projekty Kicia Graf (*.kic)",),
        )
        self.assertFalse(self.session.is_open)

    def test_choose_open_file_cancelled(self):
        self.window.results = [None]

        result = self.api.choose_open_file()

        self.assertEqual(result, {"ok": True, "cancelled": True})
        self.assertFalse(self.session.is_open)

    def test_open_valid_project(self):
        path = self.create_file()

        result = self.api.open_project(str(path))

        self.assertTrue(result["ok"])
        self.assertTrue(result["session"]["open"])
        self.assertEqual(result["session"]["path"], str(path.resolve()))
        self.assertEqual(
            result["session"]["project"]["modules"][0]["title"],
            "Moduł",
        )

    def test_invalid_json_does_not_replace_session(self):
        self.api.create_new_project("Poprzedni")
        before = self.session.status()

        path = self.directory / "invalid.kic"
        path.write_text("{invalid json", encoding="utf-8")

        result = self.api.open_project(str(path), discard_unsaved=True)

        self.assertFalse(result["ok"])
        self.assertIn("error", result)
        self.assertEqual(self.session.status(), before)

    def test_save_project(self):
        path = self.directory / "save.kic"
        self.api.create_new_project("Zapis")
        self.api.save_as(str(path))

        revision_before = self.session.status()["revision"]
        result = self.api.save_project()

        self.assertTrue(result["ok"])
        self.assertTrue(path.exists())
        self.assertFalse(result["session"]["dirty"])
        self.assertEqual(result["session"]["revision"], revision_before)

    def test_save_as_new_path(self):
        self.api.create_new_project("Nowy zapis")
        path = self.directory / "nowy-zapis"

        result = self.api.save_as(str(path))

        expected = self.directory / "nowy-zapis.kic"
        self.assertTrue(result["ok"])
        self.assertEqual(result["path"], str(expected.resolve()))
        self.assertTrue(expected.exists())

    def test_save_as_dialog_cancelled_without_session_change(self):
        self.api.create_new_project("Projekt")
        before = self.session.status()
        self.window.results = [None]

        result = self.api.save_as_dialog()

        self.assertEqual(result, {"ok": True, "cancelled": True})
        self.assertEqual(self.session.status(), before)
        self.assertEqual(self.window.calls[0][0], webview.SAVE_DIALOG)
        self.assertEqual(
            self.window.calls[0][1]["save_filename"],
            "Projekt.kic",
        )

    def test_save_as_dialog_preserves_dots_in_project_name(self):
        self.api.create_new_project("Kicia Graf 1.0")
        self.window.results = [None]

        result = self.api.save_as_dialog()

        self.assertTrue(result["ok"])
        self.assertTrue(result["cancelled"])
        self.assertEqual(
            self.window.calls[0][1]["save_filename"],
            "Kicia Graf 1.0.kic",
        )

    def test_save_as_dialog_saves_selected_path(self):
        self.api.create_new_project("Mój projekt")
        target = self.directory / "dialog.kic"
        self.window.results = [[str(target)]]

        result = self.api.save_as_dialog()

        self.assertTrue(result["ok"])
        self.assertTrue(target.exists())
        self.assertEqual(result["session"]["path"], str(target.resolve()))

    def test_preview_ai_import_does_not_change_session(self):
        before = self.session.status()
        project = project_with_module("Projekt AI")

        result = self.api.preview_ai_import(json.dumps(project))

        self.assertTrue(result["ok"])
        self.assertEqual(result["project"]["project"]["name"], "Projekt AI")
        self.assertEqual(self.session.status(), before)

    def test_preview_ai_import_reports_invalid_json(self):
        before = self.session.status()

        result = self.api.preview_ai_import("{invalid json")

        self.assertFalse(result["ok"])
        self.assertIn("JSON", result["error"])
        self.assertEqual(self.session.status(), before)

    def test_import_ai_project_creates_new_unsaved_project(self):
        project = project_with_module("Projekt AI")
        result = self.api.import_project_json(json.dumps(project))

        self.assertTrue(result["ok"])
        self.assertTrue(result["session"]["open"])
        self.assertIsNone(result["session"]["path"])
        self.assertTrue(result["session"]["dirty"])
        self.assertEqual(
            result["session"]["project"]["project"]["name"],
            "Projekt AI",
        )

    def test_import_ai_project_protects_unsaved_changes(self):
        self.api.create_new_project("Poprzedni")
        before = self.session.status()
        project = project_with_module("Projekt AI")

        result = self.api.import_project_json(json.dumps(project))

        self.assertFalse(result["ok"])
        self.assertEqual(self.session.status(), before)

    def test_import_ai_project_can_discard_unsaved_changes_explicitly(self):
        self.api.create_new_project("Poprzedni")
        project = project_with_module("Projekt AI")

        result = self.api.import_project_json(
            json.dumps(project),
            discard_unsaved=True,
        )

        self.assertTrue(result["ok"])
        self.assertEqual(
            result["session"]["project"]["project"]["name"],
            "Projekt AI",
        )
        self.assertIsNone(result["session"]["path"])
        self.assertTrue(result["session"]["dirty"])

    def test_invalid_ai_import_does_not_change_session(self):
        self.api.create_new_project("Poprzedni")
        before = self.session.status()

        result = self.api.import_project_json("{invalid json")

        self.assertFalse(result["ok"])
        self.assertEqual(self.session.status(), before)

    def test_ai_import_does_not_overwrite_existing_project_file(self):
        source = self.directory / "source.kic"
        self.api.create_new_project("Zapisany")
        self.api.save_as(str(source))
        original_content = source.read_bytes()

        result = self.api.import_project_json(
            json.dumps(project_with_module("Nowy z AI"))
        )

        self.assertTrue(result["ok"])
        self.assertIsNone(result["session"]["path"])
        self.assertEqual(source.read_bytes(), original_content)
        self.assertEqual(
            result["session"]["project"]["project"]["name"],
            "Nowy z AI",
        )

    def test_save_ai_import_dialog_saves_and_opens_new_project(self):
        target = self.directory / "Projekt AI.kic"
        self.window.results = [[str(target)]]
        before = self.session.status()

        result = self.api.save_ai_import_dialog(project_with_module("Projekt AI"))

        self.assertTrue(result["ok"])
        self.assertTrue(target.exists())
        self.assertEqual(result["session"]["path"], str(target.resolve()))
        self.assertEqual(
            result["session"]["project"]["project"]["name"],
            "Projekt AI",
        )
        self.assertNotEqual(self.session.status(), before)
        self.assertEqual(self.window.calls[0][1]["save_filename"], "Projekt AI.kic")

    def test_save_ai_import_dialog_cancel_keeps_session_unchanged(self):
        before = self.session.status()
        self.window.results = [None]

        result = self.api.save_ai_import_dialog(project_with_module("Projekt AI"))

        self.assertTrue(result["ok"])
        self.assertTrue(result["cancelled"])
        self.assertEqual(self.session.status(), before)

    def test_save_ai_import_dialog_protects_unsaved_changes(self):
        self.api.create_new_project("Poprzedni")
        before = self.session.status()

        result = self.api.save_ai_import_dialog(project_with_module("Projekt AI"))

        self.assertFalse(result["ok"])
        self.assertEqual(self.session.status(), before)
        self.assertEqual(self.window.calls, [])

    def test_save_ai_import_dialog_save_failure_keeps_session_unchanged(self):
        before = self.session.status()
        self.window.results = [[str(self.directory / "Projekt AI.kic")]]

        with patch.object(self.session.storage, "save", side_effect=OSError("Błąd zapisu")):
            result = self.api.save_ai_import_dialog(project_with_module("Projekt AI"))

        self.assertFalse(result["ok"])
        self.assertEqual(self.session.status(), before)

    def test_replace_modified_project(self):
        created = self.api.create_new_project("Replace")
        project = created["session"]["project"]
        project["modules"] = [{"id": 1, "title": "Zmieniony"}]

        result = self.api.replace_project(
            project,
            created["session"]["revision"],
        )

        self.assertTrue(result["ok"])
        self.assertEqual(
            result["session"]["project"]["modules"][0]["title"],
            "Zmieniony",
        )
        self.assertTrue(result["session"]["dirty"])

    def test_stale_revision_rejected(self):
        created = self.api.create_new_project("Revision")
        project = created["session"]["project"]

        self.api.replace_project(
            project,
            created["session"]["revision"],
        )

        result = self.api.replace_project(
            project,
            created["session"]["revision"],
        )

        self.assertFalse(result["ok"])
        self.assertIn("error", result)
        self.assertIn("zmienił się", result["error"].lower())
        self.assertEqual(
            self.session.status()["revision"],
            created["session"]["revision"] + 1,
        )

    def test_open_protects_unsaved_changes(self):
        self.api.create_new_project("Niezapisany")
        path = self.create_file("other.kic")

        before = self.session.status()
        result = self.api.open_project(str(path))

        self.assertFalse(result["ok"])
        self.assertEqual(self.session.status(), before)

        accepted = self.api.open_project(
            str(path),
            discard_unsaved=True,
        )

        self.assertTrue(accepted["ok"])
        self.assertEqual(
            accepted["session"]["project"]["project"]["name"],
            "Test",
        )

    def test_close_project(self):
        path = self.directory / "close.kic"
        self.api.create_new_project("Do zamknięcia")
        self.api.save_as(str(path))

        result = self.api.close_project()

        self.assertTrue(result["ok"])
        self.assertFalse(result["session"]["open"])
        self.assertIsNone(result["session"]["project"])

    def test_close_unsaved_new_project_returns_error(self):
        self.api.create_new_project("Niezapisany")

        result = self.api.close_project()

        self.assertFalse(result["ok"])
        self.assertTrue(self.session.is_open)

    def test_save_failure_keeps_project_in_memory(self):
        created = self.api.create_new_project("Pamięć")
        initial = created["session"]["project"]
        initial["modules"] = [{"id": 1, "title": "Początkowy"}]

        seeded = self.api.replace_project(
            initial,
            created["session"]["revision"],
        )
        self.assertTrue(seeded["ok"])

        path = self.directory / "failure.kic"
        self.api.save_as(str(path))

        current = self.session.status()
        project = current["project"]
        project["modules"][0]["title"] = "Zmiana przed błędem"

        with patch.object(
            self.session.storage,
            "save",
            side_effect=OSError("symulowany błąd zapisu"),
        ):
            result = self.api.replace_project(
                project,
                current["revision"],
            )

        self.assertFalse(result["ok"])
        after = self.session.status()
        self.assertEqual(
            after["project"]["modules"][0]["title"],
            "Zmiana przed błędem",
        )
        self.assertTrue(after["dirty"])
        self.assertTrue(path.exists())

    def test_no_public_window_or_session_attributes(self):
        self.assertFalse(hasattr(self.api, "window"))
        self.assertFalse(hasattr(self.api, "session"))
        self.assertTrue(hasattr(self.api, "_window"))
        self.assertTrue(hasattr(self.api, "_session"))

    def test_missing_window_returns_error(self):
        api = DesktopAPI(session=ProjectSession())

        result = api.choose_open_file()

        self.assertFalse(result["ok"])
        self.assertIn("error", result)

    def test_invalid_project_replacement_returns_error(self):
        created = self.api.create_new_project("Walidacja")
        invalid = new_project()
        invalid["modules"] = [{"id": True}]

        result = self.api.replace_project(
            invalid,
            created["session"]["revision"],
        )

        self.assertFalse(result["ok"])
        self.assertTrue(self.session.is_open)
        self.assertEqual(
            self.session.status()["project"]["project"]["name"],
            "Walidacja",
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
