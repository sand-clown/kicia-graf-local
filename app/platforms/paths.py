"""Wspólne lokalizacje danych użytkownika dla obsługiwanych systemów."""

from __future__ import annotations

import os
from pathlib import Path


def get_config_dir(
    *,
    environ=None,
    home=None,
    os_name=None,
):
    """Zwraca katalog konfiguracji użytkownika Kicia Graf."""
    env = os.environ if environ is None else environ
    user_home = Path.home() if home is None else Path(home)
    current_os = os.name if os_name is None else os_name

    if current_os == "nt":
        appdata = env.get("APPDATA")
        if appdata:
            return Path(appdata).expanduser() / "kicia-graf"

        return user_home / "AppData" / "Roaming" / "kicia-graf"

    config_home = env.get("XDG_CONFIG_HOME")
    if config_home:
        candidate = Path(config_home).expanduser()
        if candidate.is_absolute():
            return candidate / "kicia-graf"

    return user_home / ".config" / "kicia-graf"


def get_default_projects_dir(*, home=None):
    """Zwraca domyślny katalog projektów na każdym systemie."""
    user_home = Path.home() if home is None else Path(home)
    return user_home / "KiciaGraf"
