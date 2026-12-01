"""Lokalny adapter JavaScript–Python dla pywebview."""

import base64
import json
import mimetypes
import os
import re
import threading
from pathlib import Path

import webview


def _get_file_dialog_type(kind):
    """Zwraca typ dialogu zgodny z różnymi wersjami pywebview."""
    file_dialog = getattr(webview, "FileDialog", None)

    if file_dialog is not None and hasattr(file_dialog, kind):
        return getattr(file_dialog, kind)

    legacy_name = f"{kind}_DIALOG"
    value = getattr(webview, legacy_name, None)

    if value is None:
        raise RuntimeError(f"Brak obsługi dialogu pywebview: {kind}")

    return value() if callable(value) else value


from .session import ProjectSession
from .ai_import import prepare_ai_project


class DesktopAPI:
    """Publiczne API udostępniane przez pywebview.api."""

    def __init__(
        self,
        session=None,
        window=None,
        settings_path=None,
        default_projects_dir=None,
    ):
        self._session = session or ProjectSession()
        self._window = window

        config_home = Path(
            os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")
        ).expanduser()
        self._settings_path = Path(
            settings_path or config_home / "kicia-graf" / "settings.json"
        ).expanduser()
        self._default_projects_dir = Path(
            default_projects_dir or Path.home() / "KiciaGraf"
        ).expanduser()
        self._project_folder = self._load_project_folder()

    def _success(self, session=None, **extra):
        result = {"ok": True}
        if session is not None:
            result["session"] = session
        result.update(extra)
        return result

    def _error(self, exc):
        message = str(exc).strip()
        if not message:
            message = type(exc).__name__
        return {"ok": False, "error": message}

    def _require_window(self):
        if self._window is None:
            raise RuntimeError("Okno pywebview nie zostało podłączone")

        return self._window

    def _dialog_path(self, result):
        if not result:
            return None

        if isinstance(result, (str, Path)):
            return str(result)

        if isinstance(result, (list, tuple)):
            if not result:
                return None
            return str(result[0])

        raise RuntimeError("Dialog zwrócił nieoczekiwany wynik")

    def _json_path(self, path):
        path = Path(path).expanduser()

        if path.suffix.lower() != ".kic":
            path = path.with_suffix(".kic")

        return path

    def _suggested_filename(self):
        status = self._session.status()
        project = status.get("project")

        if not isinstance(project, dict):
            raise RuntimeError("Nie ma otwartego projektu")

        metadata = project.get("project")
        if not isinstance(metadata, dict):
            raise RuntimeError("Brak metadanych projektu")

        name = metadata.get("name", "Projekt")
        if not isinstance(name, str) or not name.strip():
            name = "Projekt"

        name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name)
        name = name.strip(" .") or "Projekt"

        filename = f"{name}.kic"
        return filename

    UI_SETTING_KEYS = {
        "kiciagraf_font",
        "kiciagraf_sidebar",
        "mm_right",
        "mm_bottom",
        "kiciagraf_labels",
        "kiciagraf_language",
    }
    UI_LANGUAGES = {"pl", "en"}

    def _read_settings(self):
        try:
            if not self._settings_path.is_file():
                return {}
            settings = json.loads(
                self._settings_path.read_text(encoding="utf-8")
            )
            return settings if isinstance(settings, dict) else {}
        except (OSError, ValueError, TypeError):
            return {}

    def _write_settings(self, settings):
        self._settings_path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self._settings_path.with_suffix(".tmp")
        temporary.write_text(
            json.dumps(settings, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        temporary.replace(self._settings_path)

    def _load_project_folder(self):
        folder = self._default_projects_dir
        configured = self._read_settings().get("project_folder")

        if isinstance(configured, str) and configured.strip():
            candidate = Path(configured).expanduser()
            if candidate.is_dir():
                folder = candidate

        folder.mkdir(parents=True, exist_ok=True)
        return folder.resolve()

    def _save_project_folder_setting(self):
        settings = self._read_settings()
        settings["project_folder"] = str(self._project_folder)
        self._write_settings(settings)

    def get_ui_settings(self):
        settings = self._read_settings()
        return self._success(
            settings={
                key: settings[key]
                for key in self.UI_SETTING_KEYS
                if key in settings
            }
        )

    def get_translation(self, language):
        try:
            if not isinstance(language, str) or language not in self.UI_LANGUAGES:
                raise ValueError("Nieobsługiwany język interfejsu.")

            project_root = Path(__file__).resolve().parent.parent
            translation_path = project_root / "static" / "i18n" / f"{language}.json"

            with translation_path.open("r", encoding="utf-8") as file:
                translations = json.load(file)

            if not isinstance(translations, dict):
                raise ValueError("Nieprawidłowy format pliku tłumaczeń.")

            return self._success(
                language=language,
                translations=translations,
            )
        except Exception as exc:
            return self._error(exc)

    def set_ui_setting(self, key, value):
        try:
            if key not in self.UI_SETTING_KEYS:
                raise ValueError("Niedozwolony klucz ustawienia interfejsu.")

            if not isinstance(value, (str, int, float, bool)):
                raise ValueError("Nieprawidłowa wartość ustawienia.")

            if key == "kiciagraf_language" and value not in self.UI_LANGUAGES:
                raise ValueError("Nieobsługiwany język interfejsu.")

            settings = self._read_settings()
            settings[key] = value
            self._write_settings(settings)
            return self._success(key=key)
        except Exception as exc:
            return self._error(exc)

    def get_project_files(self):
        try:
            self._project_folder.mkdir(parents=True, exist_ok=True)
            projects = []

            for path in sorted(
                self._project_folder.glob("*.kic"),
                key=lambda item: item.name.casefold(),
            ):
                if not path.is_file():
                    continue

                stat = path.stat()
                projects.append({
                    "name": path.stem,
                    "filename": path.name,
                    "path": str(path.resolve()),
                    "modified": stat.st_mtime,
                    "size": stat.st_size,
                })

            return self._success(
                folder=str(self._project_folder),
                projects=projects,
            )
        except Exception as exc:
            return self._error(exc)

    def choose_project_folder(self):
        try:
            window = self._require_window()
            selected = window.create_file_dialog(
                _get_file_dialog_type("FOLDER"),
                directory=str(self._project_folder),
                allow_multiple=False,
            )

            path = self._dialog_path(selected)
            if path is None:
                return self._success(
                    cancelled=True,
                    folder=str(self._project_folder),
                )

            folder = Path(path).expanduser()
            if not folder.is_dir():
                raise ValueError("Wybrana lokalizacja nie jest katalogiem")

            self._project_folder = folder.resolve()
            self._save_project_folder_setting()
            return self.get_project_files()

        except Exception as exc:
            return self._error(exc)

    def get_status(self):
        try:
            return self._success(self._session.status())
        except Exception as exc:
            return self._error(exc)

    def create_new_project(self, name="Nowy projekt", discard_unsaved=False):
        try:
            session = self._session.create_new(
                name,
                discard_unsaved=discard_unsaved,
            )
            return self._success(session)
        except Exception as exc:
            return self._error(exc)

    def choose_attachment_file(self):
        """Otwiera natywny dialog i zwraca zawartość wybranego załącznika."""
        try:
            window = self._require_window()
            selected = window.create_file_dialog(
                _get_file_dialog_type("OPEN"),
                directory=str(self._project_folder),
                allow_multiple=False,
            )
            path = self._dialog_path(selected)
            if not path:
                return self._success(cancelled=True)

            file_path = Path(path).expanduser()
            if not file_path.is_file():
                raise RuntimeError("Wybrany plik nie istnieje lub nie jest plikiem")

            if file_path.stat().st_size > 2 * 1024 * 1024:
                raise RuntimeError("Plik przekracza limit 2 MB")

            content = file_path.read_bytes()
            if len(content) > 2 * 1024 * 1024:
                raise RuntimeError("Plik przekracza limit 2 MB")

            mime_type = mimetypes.guess_type(file_path.name)[0]
            return self._success(file={
                "filename": file_path.name,
                "content": base64.b64encode(content).decode("ascii"),
                "encoding": "base64",
                "mime_type": mime_type or "application/octet-stream",
                "size": len(content),
            })
        except Exception as exc:
            return self._error(exc)

    def choose_open_file(self):
        try:
            window = self._require_window()
            selected = window.create_file_dialog(
                _get_file_dialog_type("OPEN"),
                directory=str(self._project_folder),
                allow_multiple=False,
                file_types=("Projekty Kicia Graf (*.kic)",),
            )

            path = self._dialog_path(selected)
            if path is None:
                return self._success(cancelled=True)

            return self._success(path=path)

        except Exception as exc:
            return self._error(exc)

    def open_project(self, path, discard_unsaved=False):
        try:
            if not path:
                raise ValueError("Nie wskazano pliku projektu")

            if Path(path).suffix.lower() != ".kic":
                raise ValueError("Plik projektu Kicia Graf musi mieć rozszerzenie .kic")

            session = self._session.open(
                path,
                discard_unsaved=discard_unsaved,
            )
            return self._success(session)
        except Exception as exc:
            return self._error(exc)

    def save_project(self):
        try:
            session = self._session.save()
            return self._success(session)
        except Exception as exc:
            return self._error(exc)

    def save_as_dialog(self):
        try:
            window = self._require_window()
            filename = self._suggested_filename()

            selected = window.create_file_dialog(
                _get_file_dialog_type("SAVE"),
                directory=str(self._project_folder),
                save_filename=filename,
                file_types=("Projekty Kicia Graf (*.kic)",),
            )

            path = self._dialog_path(selected)
            if path is None:
                return self._success(cancelled=True)

            return self.save_as(path)

        except Exception as exc:
            return self._error(exc)

    def save_as(self, path):
        try:
            if not path:
                raise ValueError("Nie wskazano ścieżki zapisu")

            target = self._json_path(path)
            session = self._session.save_as(target)
            return self._success(session, path=session["path"])
        except Exception as exc:
            return self._error(exc)

    def save_ai_import_dialog(self, project, discard_unsaved=False):
        """Zapisuje projekt AI przed przełączeniem aktywnej sesji."""
        try:
            if self._session.is_dirty and not discard_unsaved:
                raise ValueError(
                    "Projekt zawiera niezapisane zmiany. "
                    "Zapisz je lub jawnie potwierdź ich odrzucenie."
                )

            prepared, warnings = prepare_ai_project(project)
            metadata = prepared.get("project", {})
            name = metadata.get("name", "Projekt AI")
            if not isinstance(name, str) or not name.strip():
                name = "Projekt AI"

            filename = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name)
            filename = filename.strip(" .") or "Projekt AI"
            filename += ".kic"

            window = self._require_window()
            selected = window.create_file_dialog(
                _get_file_dialog_type("SAVE"),
                directory=str(self._project_folder),
                save_filename=filename,
                file_types=("Projekty Kicia Graf (*.kic)",),
            )

            selected_path = self._dialog_path(selected)
            if selected_path is None:
                return self._success(cancelled=True)

            target = self._json_path(selected_path).resolve()

            # Najpierw zapisujemy niezależny projekt. Sesja pozostaje nietknięta.
            self._session.storage.save(target, prepared)

            # Dopiero po udanym zapisie przełączamy aktywną sesję.
            session = self._session.open(
                target,
                discard_unsaved=discard_unsaved,
            )
            return self._success(
                session,
                path=session["path"],
                warnings=warnings,
            )

        except Exception as exc:
            return self._error(exc)

    def preview_ai_import(self, raw_json):
        """Waliduje JSON od AI i zwraca podgląd bez zmiany sesji."""
        try:
            if not isinstance(raw_json, str) or not raw_json.strip():
                raise ValueError("Wklej kod JSON projektu.")

            try:
                data = json.loads(raw_json)
            except json.JSONDecodeError as exc:
                raise ValueError(
                    f"Niepoprawny JSON (linia {exc.lineno}, kolumna {exc.colno}): "
                    f"{exc.msg}"
                ) from exc

            project, warnings = prepare_ai_project(data)
            return self._success(project=project, warnings=warnings)

        except Exception as exc:
            return self._error(exc)

    def import_project_json(self, raw_json, discard_unsaved=False):
        """Importuje JSON od AI jako nowy projekt."""
        try:
            if not isinstance(raw_json, str) or not raw_json.strip():
                raise ValueError("Wklej kod JSON projektu.")

            try:
                data = json.loads(raw_json)
            except json.JSONDecodeError as exc:
                raise ValueError(
                    f"Niepoprawny JSON (linia {exc.lineno}, kolumna {exc.colno}): "
                    f"{exc.msg}"
                ) from exc

            project, warnings = prepare_ai_project(data)
            session = self._session.import_project(
                project,
                discard_unsaved=discard_unsaved,
            )
            return self._success(session, warnings=warnings)

        except Exception as exc:
            return self._error(exc)

    def replace_project(self, project, expected_revision):
        try:
            session = self._session.replace(
                project,
                expected_revision=expected_revision,
            )
            return self._success(session)
        except Exception as exc:
            return self._error(exc)

    def export_pdf(self, html, filename="KiciaGraf.pdf", viewport_width=1600):
        """Eksportuje dokument HTML do PDF przez GTK, WebKit i Cairo."""
        try:
            if not isinstance(html, str) or not html.strip():
                raise ValueError("Nie przekazano dokumentu do eksportu.")
            if len(html.encode("utf-8")) > 10 * 1024 * 1024:
                raise ValueError("Dokument jest zbyt duży do eksportu (limit 10 MB).")

            try:
                viewport_width = int(viewport_width)
            except (TypeError, ValueError):
                viewport_width = 1600
            viewport_width = max(800, min(viewport_width, 10000))

            window = self._require_window()
            safe_name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(filename))
            safe_name = safe_name.strip(" .") or "KiciaGraf.pdf"
            if not safe_name.lower().endswith(".pdf"):
                safe_name += ".pdf"

            selected = window.create_file_dialog(
                _get_file_dialog_type("SAVE"),
                directory=str(self._project_folder),
                save_filename=safe_name,
                file_types=("Pliki PDF (*.pdf)",),
            )
            target = self._dialog_path(selected)
            if target is None:
                return self._success(cancelled=True)

            target_path = Path(target).expanduser()
            if target_path.suffix.lower() != ".pdf":
                target_path = target_path.with_suffix(".pdf")

            from gi.repository import GLib

            completed = threading.Event()
            outcome = {}

            def start_render():
                offscreen = None

                def finish_error(message):
                    outcome["error"] = str(message)
                    try:
                        if offscreen is not None:
                            offscreen.destroy()
                    finally:
                        completed.set()

                try:
                    import cairo
                    import gi
                    gi.require_version("Gtk", "3.0")
                    gi.require_version("WebKit2", "4.1")
                    from gi.repository import Gtk, WebKit2

                    offscreen = Gtk.OffscreenWindow()
                    offscreen.set_default_size(viewport_width, 900)
                    view = WebKit2.WebView()
                    view.set_size_request(viewport_width, 900)
                    offscreen.add(view)

                    def snapshot_ready(webview_view, result, _data=None):
                        try:
                            image_surface = webview_view.get_snapshot_finish(result)
                            width = image_surface.get_width()
                            height = image_surface.get_height()

                            if width <= 0 or height <= 0:
                                raise RuntimeError("Dokument nie ma poprawnych wymiarów.")
                            if width * height > 80_000_000:
                                raise RuntimeError(
                                    "Dokument jest zbyt duży do bezpiecznego renderowania."
                                )

                            page_width, page_height = 841.89, 595.28
                            margin = 24.0
                            usable_width = page_width - 2 * margin
                            usable_height = page_height - 2 * margin
                            scale = min(usable_width / width, 1.0)
                            source_page_height = usable_height / scale
                            page_count = max(
                                1, (height + source_page_height - 1) // source_page_height
                            )

                            pdf = cairo.PDFSurface(
                                str(target_path), page_width, page_height
                            )
                            context = cairo.Context(pdf)

                            for page_index in range(int(page_count)):
                                context.save()
                                context.translate(
                                    margin,
                                    margin - page_index * source_page_height * scale,
                                )
                                context.scale(scale, scale)
                                context.set_source_surface(image_surface, 0, 0)
                                context.paint()
                                context.restore()
                                if page_index + 1 < page_count:
                                    pdf.show_page()

                            pdf.finish()
                            outcome["path"] = str(target_path.resolve())
                            outcome["pages"] = int(page_count)
                            offscreen.destroy()
                            completed.set()
                        except Exception as exc:
                            finish_error(exc)

                    def on_loaded(webview_view, event):
                        if event == WebKit2.LoadEvent.FINISHED:
                            webview_view.get_snapshot(
                                WebKit2.SnapshotRegion.FULL_DOCUMENT,
                                WebKit2.SnapshotOptions.NONE,
                                None,
                                snapshot_ready,
                                None,
                            )

                    view.connect("load-changed", on_loaded)
                    offscreen.show_all()
                    view.load_html(html, None)
                except Exception as exc:
                    finish_error(exc)

                return GLib.SOURCE_REMOVE

            GLib.idle_add(start_render)

            if not completed.wait(timeout=60):
                raise TimeoutError("Eksport PDF przekroczył limit czasu (60 sekund).")
            if "error" in outcome:
                raise RuntimeError(outcome["error"])

            return self._success(
                path=outcome["path"],
                pages=outcome["pages"],
            )
        except Exception as exc:
            return self._error(exc)

    def close_app(self):
        """Zamyka całe okno lokalnej aplikacji."""
        try:
            self._require_window().destroy()
            return self._success()
        except Exception as exc:
            return self._error(exc)

    def close_project(self):
        try:
            session = self._session.close()
            return self._success(session)
        except Exception as exc:
            return self._error(exc)
