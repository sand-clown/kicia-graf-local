"""Lokalny magazyn projektów Kicia Graf. Bez bazy danych."""

from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path

from .json_storage import new_project, load_project, save_project


class ProjectStorage:
    """Niskopoziomowa obsługa plików projektów."""

    def create(self, name="Nowy projekt"):
        return new_project(name)

    def load(self, path):
        return load_project(Path(path).expanduser())

    def save(self, path, project):
        data = deepcopy(project)
        data["project"]["updated_at"] = datetime.now(
            timezone.utc
        ).isoformat()

        return save_project(Path(path).expanduser(), data)
