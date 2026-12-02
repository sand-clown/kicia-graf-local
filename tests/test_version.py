from pathlib import Path

from app import version
from app.desktop_api import DesktopAPI


ROOT = Path(__file__).resolve().parents[1]


def test_version_file_contains_release_version():
    assert (ROOT / "VERSION").read_text(encoding="utf-8").strip() == "1.1.1"


def test_get_version_returns_release_version_when_frozen(monkeypatch):
    monkeypatch.setattr(version.sys, "frozen", True, raising=False)
    assert version.get_version() == "1.1.1"


def test_get_version_marks_source_checkout_as_development(monkeypatch):
    monkeypatch.setattr(version.sys, "frozen", False, raising=False)
    result = version.get_version()
    if (ROOT / ".git").exists():
        assert result == "1.1.1 (development)"
    else:
        assert result == "1.1.1"


def test_desktop_api_exposes_central_version(monkeypatch):
    from app import desktop_api

    monkeypatch.setattr(desktop_api, "get_app_version", lambda: "1.1.1-test")
    api = object.__new__(DesktopAPI)
    assert api.get_version() == "1.1.1-test"
