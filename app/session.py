"""
Kicia Graf — aktywna sesja projektu.

Jeden użytkownik, jeden otwarty projekt, jeden plik.
Nie ma logowania, użytkowników ani współdzielenia.
"""

from copy import deepcopy
from pathlib import Path
from threading import RLock

from .storage import ProjectStorage
from .json_storage import normalize_project


class SessionError(Exception):
    pass


class NoProjectError(SessionError):
    pass


class UnsavedProjectError(SessionError):
    pass


class RevisionConflict(SessionError):
    pass


class ProjectSession:
    def __init__(self, storage=None):
        self.storage = storage or ProjectStorage()
        self._lock = RLock()

        self._project = None
        self._path = None

        self._revision = 0
        self._saved_revision = 0

    @property
    def is_open(self):
        with self._lock:
            return self._project is not None

    @property
    def is_dirty(self):
        with self._lock:
            return (
                self._project is not None
                and self._revision != self._saved_revision
            )

    def _require_project(self):
        if self._project is None:
            raise NoProjectError("Nie ma otwartego projektu")

    def _snapshot(self):
        return {
            "open": self._project is not None,
            "path": str(self._path) if self._path else None,
            "dirty": self._revision != self._saved_revision,
            "revision": self._revision,
            "project": deepcopy(self._project),
        }

    def status(self):
        with self._lock:
            return self._snapshot()

    def _ensure_can_replace(self, discard_unsaved=False):
        if (
            self._project is not None
            and self._revision != self._saved_revision
            and not discard_unsaved
        ):
            raise UnsavedProjectError(
                "Projekt zawiera niezapisane zmiany. "
                "Zapisz go lub jawnie odrzuć zmiany."
            )

    def create_new(self, name="Nowy projekt", *, discard_unsaved=False):
        with self._lock:
            self._ensure_can_replace(discard_unsaved)
            self._project = normalize_project(
                self.storage.create(name)
            )
            self._path = None

            self._revision += 1
            self._saved_revision = self._revision - 1

            return self._snapshot()

    def open(self, path, *, discard_unsaved=False):
        path = Path(path).expanduser()

        if path.suffix.lower() != ".kic":
            raise ValueError("Plik projektu Kicia Graf musi mieć rozszerzenie .kic")

        path = path.resolve()

        with self._lock:
            self._ensure_can_replace(discard_unsaved)

            # Błąd odczytu nie niszczy poprzedniego projektu.
            project = self.storage.load(path)
            self._project = project
            self._path = path

            self._revision += 1
            self._saved_revision = self._revision

            return self._snapshot()

    def _save_locked(self, path):
        self._require_project()

        saved = self.storage.save(path, self._project)

        self._project = saved
        self._saved_revision = self._revision

        return self._snapshot()

    def save(self):
        with self._lock:
            self._require_project()

            if self._path is None:
                raise UnsavedProjectError(
                    "Nowy projekt wymaga najpierw operacji Zapisz jako"
                )

            return self._save_locked(self._path)

    def save_as(self, path):
        path = Path(path).expanduser()

        if path.suffix.lower() != ".kic":
            raise ValueError("Plik projektu Kicia Graf musi mieć rozszerzenie .kic")

        path = path.resolve()

        with self._lock:
            self._require_project()

            result = self._save_locked(path)

            # Zmieniamy aktywną ścieżkę dopiero po udanym zapisie.
            self._path = path

            return self._snapshot()

    def import_project(self, project, *, discard_unsaved=False):
        """
        Importuje zwalidowany projekt jako nowy projekt bez ścieżki pliku.
        Nie zapisuje importu do pliku poprzedniego projektu.
        """
        normalized = normalize_project(project)

        with self._lock:
            self._ensure_can_replace(discard_unsaved)

            self._project = normalized
            self._path = None
            self._revision += 1
            self._saved_revision = self._revision - 1

            return self._snapshot()

    def replace(self, project, expected_revision=None):
        """
        Przyjmuje kompletny zmieniony projekt z interfejsu.

        Jeżeli projekt ma już ścieżkę, następuje natychmiastowy
        zapis atomowy do tego samego pliku.
        """

        normalized = normalize_project(project)

        with self._lock:
            self._require_project()

            if (
                expected_revision is not None
                and expected_revision != self._revision
            ):
                raise RevisionConflict(
                    "Projekt zmienił się od ostatniego odczytu"
                )

            self._project = normalized
            self._revision += 1

            if self._path is not None:
                self._save_locked(self._path)

            return self._snapshot()

    def close(self):
        with self._lock:
            self._require_project()

            if self._revision != self._saved_revision:
                if self._path is None:
                    raise UnsavedProjectError(
                        "Projekt nie ma jeszcze pliku docelowego"
                    )

                self._save_locked(self._path)

            self._project = None
            self._path = None

            self._revision += 1
            self._saved_revision = self._revision

            return self._snapshot()
