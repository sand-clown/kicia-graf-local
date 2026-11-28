"""Natywny magazyn projektów Kicia Graf — format v1."""

import base64
import binascii
import json
import math
import os
import tempfile
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path


FORMAT_NAME = "kicia-graf"
FORMAT_VERSION = 1
DIRECTIONS = {"BOTH", "A_TO_B", "B_TO_A"}


class ProjectFormatError(ValueError):
    """Nieprawidłowy lub nieobsługiwany format projektu."""


def _now():
    return datetime.now(timezone.utc).isoformat()


def _positive_int(value):
    return isinstance(value, int) and not isinstance(value, bool) and value > 0


def _record_id(value, label):
    if isinstance(value, bool) or not (
        _positive_int(value)
        or (isinstance(value, str) and bool(value.strip()))
    ):
        raise ProjectFormatError(
            f"{label}: wymagany dodatni identyfikator liczbowy lub tekstowy"
        )


def new_project(name="Nowy projekt"):
    now = _now()
    return {
        "format": FORMAT_NAME,
        "format_version": FORMAT_VERSION,
        "project": {
            "id": None,
            "name": name,
            "created_at": now,
            "updated_at": now,
        },
        "modules": [],
        "connections": [],
        "attachments": [],
    }


def normalize_project(data):
    """Tworzy niezależną kopię projektu i uzupełnia dozwolone wartości domyślne."""

    if not isinstance(data, dict):
        raise ProjectFormatError("Projekt musi być obiektem JSON")

    if data.get("format") != FORMAT_NAME:
        raise ProjectFormatError(
            f"Nieobsługiwany format: {data.get('format')!r}"
        )

    version = data.get("format_version")
    if isinstance(version, bool) or not isinstance(version, int):
        raise ProjectFormatError("Nieprawidłowe pole format_version")

    if version != FORMAT_VERSION:
        raise ProjectFormatError(
            f"Nieobsługiwana wersja formatu: {version}; "
            f"obsługiwana: {FORMAT_VERSION}"
        )

    result = deepcopy(data)

    project = result.get("project")
    if not isinstance(project, dict):
        raise ProjectFormatError("Pole project musi być obiektem")

    project.setdefault("id", None)
    project.setdefault("name", "Nowy projekt")
    project.setdefault("created_at", _now())
    project.setdefault("updated_at", _now())

    if not isinstance(project["name"], str):
        raise ProjectFormatError("project.name musi być tekstem")

    for field in ("modules", "connections", "attachments"):
        result.setdefault(field, [])
        if not isinstance(result[field], list):
            raise ProjectFormatError(f"{field} musi być tablicą")

    defaults = {
        "title": "",
        "description": "",
        "status": "red",
        "x": 0,
        "y": 0,
        "w": 220,
        "h": 130,
        "notes": "",
        "checklist": [],
        "tags": [],
    }

    for module in result["modules"]:
        if not isinstance(module, dict):
            raise ProjectFormatError("Moduł musi być obiektem")

        for key, value in defaults.items():
            if key not in module:
                module[key] = deepcopy(value)

    for connection in result["connections"]:
        if not isinstance(connection, dict):
            raise ProjectFormatError("Połączenie musi być obiektem")
        connection.setdefault("direction", "BOTH")

    for attachment in result["attachments"]:
        if not isinstance(attachment, dict):
            raise ProjectFormatError("Załącznik musi być obiektem")
        attachment.setdefault("encoding", "utf-8")

    validate_project(result)
    return result


def validate_project(data):
    """Waliduje strukturę projektu, identyfikatory i wszystkie relacje."""

    if not isinstance(data, dict):
        raise ProjectFormatError("Projekt musi być obiektem JSON")

    if data.get("format") != FORMAT_NAME:
        raise ProjectFormatError("Nieprawidłowy format projektu")

    version = data.get("format_version")
    if type(version) is not int or version != FORMAT_VERSION:
        raise ProjectFormatError(
            f"Nieobsługiwana wersja formatu: {version!r}"
        )

    if not isinstance(data.get("project"), dict):
        raise ProjectFormatError("Brak metadanych projektu")

    modules = data.get("modules")
    connections = data.get("connections")
    attachments = data.get("attachments")

    if not isinstance(modules, list):
        raise ProjectFormatError("modules musi być tablicą")
    if not isinstance(connections, list):
        raise ProjectFormatError("connections musi być tablicą")
    if not isinstance(attachments, list):
        raise ProjectFormatError("attachments musi być tablicą")

    module_map = {}

    for module in modules:
        if not isinstance(module, dict):
            raise ProjectFormatError("Moduł musi być obiektem")

        mid = module.get("id")
        if not _positive_int(mid):
            raise ProjectFormatError(
                "ID modułu musi być dodatnią liczbą całkowitą; "
                "True i False są niedozwolone"
            )

        if mid in module_map:
            raise ProjectFormatError(f"Powtarzające się ID modułu: {mid}")

        module_map[mid] = module

        for field in ("title", "description", "status", "notes"):
            if not isinstance(module.get(field), str):
                raise ProjectFormatError(
                    f"Moduł {mid}: {field} musi być tekstem"
                )

        for field in ("x", "y", "w", "h"):
            value = module.get(field)
            if (
                isinstance(value, bool)
                or not isinstance(value, (int, float))
                or (
                    isinstance(value, float)
                    and not math.isfinite(value)
                )
            ):
                raise ProjectFormatError(
                    f"Moduł {mid}: {field} musi być skończoną liczbą"
                )

        for field in ("checklist", "tags"):
            value = module.get(field)
            if not isinstance(value, list) or not all(
                isinstance(item, str) for item in value
            ):
                raise ProjectFormatError(
                    f"Moduł {mid}: {field} musi być tablicą tekstów"
                )

        if "auto_status" in module and not isinstance(
            module["auto_status"], bool
        ):
            raise ProjectFormatError(
                f"Moduł {mid}: auto_status musi być wartością logiczną"
            )

    # Walidacja hierarchii.
    for mid, module in module_map.items():
        parent = module.get("parent_id")

        if parent is None:
            continue

        if not _positive_int(parent) or parent not in module_map:
            raise ProjectFormatError(
                f"Moduł {mid}: nieistniejący lub nieprawidłowy rodzic"
            )

        if parent == mid:
            raise ProjectFormatError(
                f"Moduł {mid} nie może być własnym rodzicem"
            )

    # Wykrywanie cykli.
    for start in module_map:
        visited = set()
        current = start

        while current is not None:
            if current in visited:
                raise ProjectFormatError(
                    f"Wykryto cykl hierarchii przy module {current}"
                )

            visited.add(current)
            current = module_map[current].get("parent_id")

    # Walidacja połączeń.
    connection_ids = set()

    for connection in connections:
        if not isinstance(connection, dict):
            raise ProjectFormatError("Połączenie musi być obiektem")

        cid = connection.get("id")
        _record_id(cid, "Połączenie")

        if cid in connection_ids:
            raise ProjectFormatError(
                f"Powtarzające się ID połączenia: {cid}"
            )
        connection_ids.add(cid)

        source = connection.get("from_module")
        target = connection.get("to_module")

        if not _positive_int(source) or source not in module_map:
            raise ProjectFormatError(
                "Nieistniejący from_module w połączeniu"
            )

        if not _positive_int(target) or target not in module_map:
            raise ProjectFormatError(
                "Nieistniejący to_module w połączeniu"
            )

        direction = connection.get("direction")
        if not isinstance(direction, str) or direction not in DIRECTIONS:
            raise ProjectFormatError(
                f"Nieprawidłowy kierunek: {direction!r}"
            )

    # Walidacja załączników.
    attachment_ids = set()

    for attachment in attachments:
        if not isinstance(attachment, dict):
            raise ProjectFormatError("Załącznik musi być obiektem")

        aid = attachment.get("id")
        _record_id(aid, "Załącznik")

        if aid in attachment_ids:
            raise ProjectFormatError(
                f"Powtarzające się ID załącznika: {aid}"
            )
        attachment_ids.add(aid)

        mid = attachment.get("module_id")
        if not _positive_int(mid) or mid not in module_map:
            raise ProjectFormatError(
                "Załącznik wskazuje nieistniejący moduł"
            )

        filename = attachment.get("filename")
        if not isinstance(filename, str) or not filename.strip():
            raise ProjectFormatError(
                "Załącznik musi mieć nazwę filename"
            )

        content = attachment.get("content")
        if not isinstance(content, str):
            raise ProjectFormatError(
                "Zawartość załącznika musi być tekstem"
            )

        encoding = attachment.get("encoding", "utf-8")

        if encoding == "utf-8":
            try:
                content_size = len(content.encode("utf-8"))
            except UnicodeEncodeError as exc:
                raise ProjectFormatError(
                    "Nieprawidłowa zawartość UTF-8 załącznika"
                ) from exc

        elif encoding == "base64":
            try:
                content_size = len(
                    base64.b64decode(content, validate=True)
                )
            except (binascii.Error, ValueError) as exc:
                raise ProjectFormatError(
                    "Nieprawidłowa zawartość Base64 załącznika"
                ) from exc

        else:
            raise ProjectFormatError(
                f"Nieobsługiwane kodowanie: {encoding!r}"
            )

        if "mime_type" in attachment:
            mime = attachment["mime_type"]
            if not isinstance(mime, str) or not mime.strip():
                raise ProjectFormatError(
                    "mime_type musi być niepustym tekstem"
                )

        if "size" in attachment:
            size = attachment["size"]

            if (
                isinstance(size, bool)
                or not isinstance(size, int)
                or size < 0
            ):
                raise ProjectFormatError(
                    "size musi być nieujemną liczbą całkowitą"
                )

            if size != content_size:
                raise ProjectFormatError(
                    f"Nieprawidłowy size załącznika: "
                    f"{size}, oczekiwano {content_size}"
                )

    return True


def load_project(path):
    """Odczytuje i normalizuje projekt JSON."""

    path = Path(path)

    try:
        with path.open("r", encoding="utf-8") as file:
            data = json.load(file)

    except json.JSONDecodeError as exc:
        raise ProjectFormatError(
            f"Nieprawidłowy JSON: {exc}"
        ) from exc

    except UnicodeDecodeError as exc:
        raise ProjectFormatError(
            "Plik projektu nie jest poprawnym UTF-8"
        ) from exc

    except OSError as exc:
        raise ProjectFormatError(
            f"Nie można odczytać projektu: {exc}"
        ) from exc

    return normalize_project(data)


def save_project(path, data):
    """Zapis atomowy z fsync i os.replace."""

    path = Path(path)

    # Walidacja przed dotknięciem pliku docelowego.
    normalized = normalize_project(data)

    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = None

    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=path.parent,
            prefix=f".{path.name}.",
            suffix=".tmp",
            delete=False,
        ) as file:

            temp_path = Path(file.name)

            json.dump(
                normalized,
                file,
                ensure_ascii=False,
                indent=2,
                allow_nan=False,
            )

            file.write("\n")
            file.flush()
            os.fsync(file.fileno())

        os.replace(temp_path, path)
        temp_path = None

    finally:
        if temp_path is not None:
            try:
                temp_path.unlink(missing_ok=True)
            except OSError:
                pass

    return normalized
