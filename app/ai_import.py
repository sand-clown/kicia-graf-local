"""Przygotowanie i kontrola projektów importowanych z JSON wygenerowanego przez AI."""

from copy import deepcopy

from .json_storage import ProjectFormatError, normalize_project


ALLOWED_STATUSES = {
    "red",
    "yellow",
    "blue",
    "green",
    "gray",
    "brown",
    "purple",
    "white",
    "orange",
}

MODULE_DEFAULTS = {
    "title",
    "description",
    "status",
    "x",
    "y",
    "w",
    "h",
    "notes",
    "checklist",
    "tags",
}


def prepare_ai_project(data):
    """
    Sprawdza projekt przed importem, uzupełnia bezpieczne wartości domyślne
    i zwraca (znormalizowany_projekt, lista_ostrzeżeń).

    Nie zmienia danych wejściowych i nie naprawia niejednoznacznych relacji.
    """

    if not isinstance(data, dict):
        raise ProjectFormatError("Projekt musi być obiektem JSON")

    source = deepcopy(data)
    warnings = []

    if "module_files" in source:
        raise ProjectFormatError(
            "Wykryto stare pole module_files. "
            "Załączniki muszą znajdować się w natywnej tablicy attachments. "
            "Nie można bezpiecznie przenieść ich automatycznie."
        )

    modules = source.get("modules")
    if isinstance(modules, list):
        module_map = {}

        for index, module in enumerate(modules, start=1):
            if not isinstance(module, dict):
                continue

            module_id = module.get("id")
            if isinstance(module_id, int) and not isinstance(module_id, bool):
                if module_id not in module_map:
                    module_map[module_id] = module

            missing = MODULE_DEFAULTS.difference(module)
            if missing:
                warnings.append(
                    f"Moduł na pozycji {index}: uzupełniono pola "
                    f"{', '.join(sorted(missing))} wartościami domyślnymi."
                )

            status = module.get("status", "red")
            if not isinstance(status, str) or status not in ALLOWED_STATUSES:
                raise ProjectFormatError(
                    f"Moduł na pozycji {index}: nieznany status {status!r}. "
                    "Dozwolone statusy: "
                    + ", ".join(sorted(ALLOWED_STATUSES))
                )

        # Import AI dopuszcza wyłącznie poziom główny i jedno piętro dzieci.
        for module_id, module in module_map.items():
            parent_id = module.get("parent_id")
            if parent_id is None:
                continue

            parent = module_map.get(parent_id)
            if parent is None:
                continue  # Szczegółowy błąd zgłosi normalizator.

            if parent.get("parent_id") is not None:
                raise ProjectFormatError(
                    f"Moduł {module_id} jest dzieckiem modułu {parent_id}, "
                    "który sam jest dzieckiem. Maksymalna głębokość "
                    "hierarchii importowanego projektu wynosi jeden poziom."
                )

    connections = source.get("connections")
    if isinstance(connections, list):
        for index, connection in enumerate(connections, start=1):
            if not isinstance(connection, dict):
                continue

            if "direction" not in connection:
                warnings.append(
                    f"Połączenie na pozycji {index}: brak direction; "
                    "przyjęto BOTH (dwa przeciwne groty)."
                )

    if "modules" not in source:
        warnings.append("Brak tablicy modules; utworzono pustą tablicę.")
    if "connections" not in source:
        warnings.append("Brak tablicy connections; utworzono pustą tablicę.")
    if "attachments" not in source:
        warnings.append("Brak tablicy attachments; utworzono pustą tablicę.")

    normalized = normalize_project(source)

    return normalized, warnings
