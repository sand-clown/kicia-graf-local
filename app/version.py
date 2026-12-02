"""Centralne źródło wersji Kicia Graf Local."""

import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
_VERSION_FILE = _ROOT / "VERSION"


def get_version():
    """Zwraca wersję wydania lub oznaczoną wersję developerską."""
    version = _VERSION_FILE.read_text(encoding="utf-8").strip()
    if not version:
        raise RuntimeError("Plik VERSION jest pusty")

    if not getattr(sys, "frozen", False) and (_ROOT / ".git").exists():
        return f"{version} (development)"

    return version
