import base64
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import json_storage
from app.json_storage import (
    ProjectFormatError,
    load_project,
    new_project,
    normalize_project,
    save_project,
    validate_project,
)
from app.session import ProjectSession
from app.storage import ProjectStorage


def sample_project():
    project = new_project("Projekt testowy")
    project["modules"] = [
        {
            "id": 1,
            "title": "Moduł główny",
            "description": "Opis po polsku: zażółć gęślą jaźń.",
            "status": "green",
            "x": 10,
            "y": 20,
            "w": 220,
            "h": 130,
            "parent_id": None,
            "notes": "Pierwsza notatka",
            "checklist": ["Zadanie 1", "Zadanie 2"],
            "tags": ["test", "polski"],
        },
        {
            "id": 2,
            "title": "Moduł podrzędny",
            "description": "",
            "status": "blue",
            "x": 300,
            "y": 200,
            "w": 220,
            "h": 130,
            "parent_id": 1,
            "notes": "",
            "checklist": [],
            "tags": [],
        },
    ]
    project["connections"] = [
        {
            "id": "connection-1",
            "from_module": 1,
            "to_module": 2,
            "direction": "A_TO_B",
        }
    ]
    content = base64.b64encode(b"Hello").decode("ascii")
    project["attachments"] = [
        {
            "id": "attachment-1",
            "module_id": 1,
            "filename": "hello.txt",
            "content": content,
            "encoding": "base64",
            "mime_type": "text/plain",
            "size": 5,
        }
    ]
    return project


class JsonStorageTests(unittest.TestCase):

    def test_new_empty_project(self):
        project = normalize_project(new_project())
        self.assertEqual(project["format"], "kicia-graf")
        self.assertEqual(project["format_version"], 1)
        self.assertEqual(project["modules"], [])
        self.assertEqual(project["connections"], [])
        self.assertEqual(project["attachments"], [])

    def test_normalize_valid_project(self):
        normalized = normalize_project(sample_project())
        self.assertTrue(validate_project(normalized))
        self.assertEqual(len(normalized["modules"]), 2)
        self.assertEqual(normalized["connections"][0]["direction"], "A_TO_B")

    def test_polish_characters_round_trip(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "projekt.json"
            save_project(path, sample_project())
            loaded = load_project(path)
            self.assertEqual(
                loaded["modules"][0]["description"],
                "Opis po polsku: zażółć gęślą jaźń.",
            )
            raw = path.read_text(encoding="utf-8")
            self.assertIn("zażółć", raw)

    def test_unknown_fields_are_preserved(self):
        project = sample_project()
        project["custom_project_field"] = {"nested": [1, 2, 3]}
        project["modules"][0]["custom_module_field"] = {"x": "y"}
        project["connections"][0]["custom_connection_field"] = 123
        project["attachments"][0]["custom_attachment_field"] = True

        result = normalize_project(project)

        self.assertEqual(result["custom_project_field"], {"nested": [1, 2, 3]})
        self.assertEqual(
            result["modules"][0]["custom_module_field"], {"x": "y"}
        )
        self.assertEqual(
            result["connections"][0]["custom_connection_field"], 123
        )
        self.assertIs(
            result["attachments"][0]["custom_attachment_field"], True
        )

    def test_normalize_does_not_mutate_input(self):
        project = sample_project()
        project["modules"][0]["custom"] = {"items": [1, 2]}
        original = json.loads(json.dumps(project))

        normalize_project(project)

        self.assertEqual(project, original)

    def test_missing_module_fields_get_defaults(self):
        project = new_project()
        project["modules"] = [{"id": 1}]
        result = normalize_project(project)
        module = result["modules"][0]

        self.assertEqual(module["title"], "")
        self.assertEqual(module["description"], "")
        self.assertEqual(module["status"], "red")
        self.assertEqual(module["x"], 0)
        self.assertEqual(module["y"], 0)
        self.assertEqual(module["w"], 220)
        self.assertEqual(module["h"], 130)
        self.assertEqual(module["notes"], "")
        self.assertEqual(module["checklist"], [])
        self.assertEqual(module["tags"], [])

    def test_duplicate_module_ids_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1}, {"id": 1}]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_invalid_module_ids_rejected(self):
        for invalid_id in (0, -1, True, False, 1.0, "1", None):
            with self.subTest(module_id=invalid_id):
                project = new_project()
                project["modules"] = [{"id": invalid_id}]
                with self.assertRaises(ProjectFormatError):
                    normalize_project(project)

    def test_missing_parent_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1, "parent_id": 99}]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_self_parent_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1, "parent_id": 1}]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_parent_cycle_rejected(self):
        project = new_project()
        project["modules"] = [
            {"id": 1, "parent_id": 2},
            {"id": 2, "parent_id": 3},
            {"id": 3, "parent_id": 1},
        ]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_checklist_and_tags_must_be_string_lists(self):
        for field in ("checklist", "tags"):
            for value in ("tekst", [1], {"item": "x"}):
                with self.subTest(field=field, value=value):
                    project = new_project()
                    project["modules"] = [{"id": 1, field: value}]
                    with self.assertRaises(ProjectFormatError):
                        normalize_project(project)

    def test_auto_status_must_be_boolean(self):
        for value in ("true", 1, 0, None):
            with self.subTest(value=value):
                project = new_project()
                project["modules"] = [{"id": 1, "auto_status": value}]
                with self.assertRaises(ProjectFormatError):
                    normalize_project(project)

    def test_missing_connection_endpoint_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1}, {"id": 2}]
        project["connections"] = [
            {"id": "c1", "from_module": 1, "to_module": 99}
        ]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_invalid_connection_direction_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1}, {"id": 2}]
        project["connections"] = [
            {
                "id": "c1",
                "from_module": 1,
                "to_module": 2,
                "direction": "SIDEWAYS",
            }
        ]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_missing_connection_direction_defaults_to_both(self):
        project = new_project()
        project["modules"] = [{"id": 1}, {"id": 2}]
        project["connections"] = [
            {"id": "c1", "from_module": 1, "to_module": 2}
        ]
        result = normalize_project(project)
        self.assertEqual(result["connections"][0]["direction"], "BOTH")

    def test_duplicate_connection_ids_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1}, {"id": 2}]
        project["connections"] = [
            {"id": "same", "from_module": 1, "to_module": 2},
            {"id": "same", "from_module": 2, "to_module": 1},
        ]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_attachment_with_missing_module_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1}]
        project["attachments"] = [
            {
                "id": "a1",
                "module_id": 99,
                "filename": "test.txt",
                "content": "test",
            }
        ]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_invalid_attachment_encoding_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1}]
        project["attachments"] = [
            {
                "id": "a1",
                "module_id": 1,
                "filename": "test.bin",
                "content": "not-base64!",
                "encoding": "base64",
            }
        ]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_invalid_attachment_size_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1}]
        project["attachments"] = [
            {
                "id": "a1",
                "module_id": 1,
                "filename": "test.txt",
                "content": "abc",
                "encoding": "utf-8",
                "size": 99,
            }
        ]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_duplicate_attachment_ids_rejected(self):
        project = new_project()
        project["modules"] = [{"id": 1}]
        base = {
            "module_id": 1,
            "filename": "test.txt",
            "content": "abc",
        }
        project["attachments"] = [
            {"id": "same", **base},
            {"id": "same", **base},
        ]
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_unsupported_format_rejected(self):
        project = new_project()
        project["format"] = "old-format"
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_unsupported_version_rejected(self):
        project = new_project()
        project["format_version"] = 2
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_boolean_version_rejected(self):
        project = new_project()
        project["format_version"] = True
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

    def test_legacy_module_files_not_migrated(self):
        project = new_project()
        project["modules"] = [{"id": 1}]
        project["module_files"] = [
            {
                "module_id": 1,
                "filename": "old.txt",
                "content": "legacy",
            }
        ]
        result = normalize_project(project)
        self.assertEqual(result["attachments"], [])
        self.assertIn("module_files", result)

    def test_invalid_data_does_not_overwrite_existing_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "projekt.json"
            original = '{"original": true}\n'
            path.write_text(original, encoding="utf-8")

            invalid = new_project()
            invalid["modules"] = [{"id": True}]

            with self.assertRaises(ProjectFormatError):
                save_project(path, invalid)

            self.assertEqual(path.read_text(encoding="utf-8"), original)

    def test_temp_write_failure_does_not_overwrite_existing_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "projekt.json"
            original = '{"original": true}\n'
            path.write_text(original, encoding="utf-8")

            with patch.object(
                json_storage.os,
                "fsync",
                side_effect=OSError("symulowany błąd fsync"),
            ):
                with self.assertRaises(OSError):
                    save_project(path, sample_project())

            self.assertEqual(path.read_text(encoding="utf-8"), original)
            leftovers = list(Path(tmp).glob(".projekt.json.*.tmp"))
            self.assertEqual(leftovers, [])

    def test_storage_api_round_trip(self):
        storage = ProjectStorage()

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "storage.json"
            project = storage.create("Storage API")
            project["modules"] = [{"id": 1, "title": "Test"}]

            storage.save(path, project)
            loaded = storage.load(path)

            self.assertEqual(loaded["project"]["name"], "Storage API")
            self.assertEqual(loaded["modules"][0]["title"], "Test")

    def test_session_api_round_trip(self):
        session = ProjectSession()

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "session.kic"

            created = session.create_new("Sesja testowa")
            self.assertTrue(created["open"])
            self.assertTrue(session.is_dirty)

            project = created["project"]
            project["modules"] = [{"id": 1, "title": "Moduł sesji"}]

            replaced = session.replace(
                project,
                expected_revision=created["revision"],
            )
            self.assertTrue(replaced["dirty"])

            saved = session.save_as(path)
            self.assertFalse(saved["dirty"])
            self.assertTrue(path.exists())

            reopened = ProjectSession()
            opened = reopened.open(path)

            self.assertEqual(
                opened["project"]["modules"][0]["title"],
                "Moduł sesji",
            )
            self.assertFalse(opened["dirty"])



    def test_float_version_rejected(self):
        project = new_project()
        project["format_version"] = 1.0
        with self.assertRaises(ProjectFormatError):
            normalize_project(project)

        with self.assertRaises(ProjectFormatError):
            validate_project(project)

    def test_invalid_direction_type_rejected(self):
        for value in ([], {}, 1, None):
            with self.subTest(direction=value):
                project = new_project()
                project["modules"] = [{"id": 1}, {"id": 2}]
                project["connections"] = [
                    {
                        "id": "c1",
                        "from_module": 1,
                        "to_module": 2,
                        "direction": value,
                    }
                ]
                with self.assertRaises(ProjectFormatError):
                    normalize_project(project)

    def test_very_large_integer_coordinate_is_valid(self):
        project = new_project()
        project["modules"] = [{"id": 1, "x": 10**1000}]
        result = normalize_project(project)
        self.assertEqual(result["modules"][0]["x"], 10**1000)

    def test_non_finite_float_coordinate_rejected(self):
        for value in (float("nan"), float("inf"), float("-inf")):
            with self.subTest(value=value):
                project = new_project()
                project["modules"] = [{"id": 1, "x": value}]
                with self.assertRaises(ProjectFormatError):
                    normalize_project(project)


if __name__ == "__main__":
    unittest.main(verbosity=2)
