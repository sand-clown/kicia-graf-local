import base64
import unittest

from app.ai_import import prepare_ai_project
from app.json_storage import ProjectFormatError, new_project


class AIImportTests(unittest.TestCase):

    def project(self):
        return new_project("Test AI")

    def test_valid_project(self):
        project = self.project()
        project["modules"] = [{
            "id": 1,
            "title": "Moduł",
            "description": "",
            "status": "red",
            "x": 0,
            "y": 0,
            "w": 220,
            "h": 130,
            "notes": "",
            "checklist": [],
            "tags": [],
        }]

        normalized, warnings = prepare_ai_project(project)

        self.assertEqual(normalized["modules"][0]["title"], "Moduł")
        self.assertEqual(warnings, [])

    def test_missing_module_fields_are_defaulted_with_warning(self):
        project = self.project()
        project["modules"] = [{"id": 1}]

        normalized, warnings = prepare_ai_project(project)

        self.assertEqual(normalized["modules"][0]["status"], "red")
        self.assertTrue(any("uzupełniono pola" in item for item in warnings))

    def test_missing_direction_defaults_to_both_with_warning(self):
        project = self.project()
        project["modules"] = [{"id": 1}, {"id": 2}]
        project["connections"] = [
            {"id": 1, "from_module": 1, "to_module": 2}
        ]

        normalized, warnings = prepare_ai_project(project)

        self.assertEqual(normalized["connections"][0]["direction"], "BOTH")
        self.assertTrue(any("przyjęto BOTH" in item for item in warnings))

    def test_missing_arrays_are_reported(self):
        project = self.project()
        del project["modules"]
        del project["connections"]
        del project["attachments"]

        normalized, warnings = prepare_ai_project(project)

        self.assertEqual(normalized["modules"], [])
        self.assertEqual(normalized["connections"], [])
        self.assertEqual(normalized["attachments"], [])
        self.assertEqual(len(warnings), 3)

    def test_unknown_status_is_rejected(self):
        project = self.project()
        project["modules"] = [{"id": 1, "status": "unknown"}]

        with self.assertRaises(ProjectFormatError):
            prepare_ai_project(project)

    def test_non_string_status_is_rejected_cleanly(self):
        for status in ([], {}, 123, True):
            with self.subTest(status=status):
                project = self.project()
                project["modules"] = [{"id": 1, "status": status}]

                with self.assertRaises(ProjectFormatError):
                    prepare_ai_project(project)

    def test_one_child_level_is_allowed(self):
        project = self.project()
        project["modules"] = [
            {"id": 1, "title": "Rodzic"},
            {"id": 2, "title": "Dziecko", "parent_id": 1},
        ]

        normalized, _ = prepare_ai_project(project)

        self.assertEqual(normalized["modules"][1]["parent_id"], 1)

    def test_grandchild_is_rejected(self):
        project = self.project()
        project["modules"] = [
            {"id": 1, "title": "Rodzic"},
            {"id": 2, "title": "Dziecko", "parent_id": 1},
            {"id": 3, "title": "Wnuk", "parent_id": 2},
        ]

        with self.assertRaises(ProjectFormatError):
            prepare_ai_project(project)

    def test_legacy_module_files_are_rejected(self):
        project = self.project()
        project["module_files"] = []

        with self.assertRaises(ProjectFormatError):
            prepare_ai_project(project)

    def test_invalid_base64_is_rejected(self):
        project = self.project()
        project["modules"] = [{"id": 1}]
        project["attachments"] = [{
            "id": 1,
            "module_id": 1,
            "filename": "plik.bin",
            "content": "%%%invalid%%%",
            "encoding": "base64",
        }]

        with self.assertRaises(ProjectFormatError):
            prepare_ai_project(project)

    def test_duplicate_module_ids_are_rejected(self):
        project = self.project()
        project["modules"] = [{"id": 1}, {"id": 1}]

        with self.assertRaises(ProjectFormatError):
            prepare_ai_project(project)

    def test_input_is_not_mutated(self):
        project = self.project()
        project["modules"] = [{"id": 1}]
        original = {
            "format": project["format"],
            "format_version": project["format_version"],
            "project": dict(project["project"]),
            "modules": [dict(project["modules"][0])],
            "connections": [],
            "attachments": [],
        }

        prepare_ai_project(project)

        self.assertEqual(project, original)


if __name__ == "__main__":
    unittest.main()
