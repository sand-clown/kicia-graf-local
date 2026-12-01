"""Display Compatibility Manager for Kicia Graf Local."""

from __future__ import annotations

import json
import os
import re
import sys
import tempfile
from pathlib import Path

VALID_MODES = ("auto", "standard", "no-compositing", "no-dmabuf")

MODE_LABELS = {
    "auto": "Automatyczny dobór (zalecany)",
    "standard": "Standardowe renderowanie",
    "no-compositing": "Bez Compositing Mode",
    "no-dmabuf": "Bez DMA-BUF Renderer",
}

DEFAULT_SETTINGS = {
    "schema_version": 1,
    "display_mode": "auto",
    "confirmed": False,
    "confirmed_fingerprint": None,
    "startup_notice_shown": False,
}


def get_settings_path(env=None, home=None):
    env = os.environ if env is None else env
    home = Path.home() if home is None else Path(home)

    config_home = Path(env.get("XDG_CONFIG_HOME", home / ".config")).expanduser()
    if not config_home.is_absolute():
        config_home = home / ".config"

    return config_home / "kicia-graf" / "display-settings.json"


def load_settings(path):
    settings = DEFAULT_SETTINGS.copy()
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return settings

        mode = data.get("display_mode", "auto")
        mode_valid = mode in VALID_MODES

        if not mode_valid:
            mode = "auto"

        settings["display_mode"] = mode
        settings["confirmed"] = (
            mode_valid and data.get("confirmed") is True
        )
        settings["confirmed_fingerprint"] = (
            data.get("confirmed_fingerprint") if mode_valid else None
        )
        settings["startup_notice_shown"] = (
            data.get("startup_notice_shown") is True
        )
    except (OSError, ValueError, TypeError):
        pass

    return settings


def save_settings(path, settings):
    """Atomowy zapis ustawień użytkownika z ograniczonymi uprawnieniami."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)

    data = DEFAULT_SETTINGS.copy()
    data.update(settings)

    if data["display_mode"] not in VALID_MODES:
        raise ValueError("Nieprawidłowy tryb renderowania")

    fd, temporary_name = tempfile.mkstemp(
        prefix=".display-settings-",
        suffix=".tmp",
        dir=path.parent,
    )

    try:
        if os.name == "posix":
            os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            json.dump(data, file, ensure_ascii=False, indent=2)
            file.write("\n")
            file.flush()
            os.fsync(file.fileno())

        os.replace(temporary_name, path)

        if os.name == "posix":
            directory_fd = os.open(path.parent, os.O_RDONLY)
            try:
                os.fsync(directory_fd)
            finally:
                os.close(directory_fd)
    except Exception:
        try:
            os.unlink(temporary_name)
        except FileNotFoundError:
            pass
        raise


def read_nvidia_driver_version(path=Path("/proc/driver/nvidia/version")):
    try:
        content = Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None

    match = re.search(r"\b(\d+\.\d+\.\d+)\b", content)
    return match.group(1) if match else None


def read_gpu_devices(drm_root=Path("/sys/class/drm")):
    """Odczytuje identyfikatory PCI i sterowniki bez lspci."""
    devices = []

    for device_path in sorted(Path(drm_root).glob("card*/device")):
        try:
            vendor = int((device_path / "vendor").read_text().strip(), 16)
            device = int((device_path / "device").read_text().strip(), 16)
        except (OSError, ValueError):
            continue

        driver = None
        try:
            driver = (device_path / "driver").resolve().name
        except OSError:
            pass

        devices.append({
            "vendor": vendor,
            "device": device,
            "driver": driver,
        })

    return devices


def read_webkit_version():
    """Pobiera wersję WebKitGTK z typelib, bez uruchamiania WebView."""
    try:
        import gi

        gi.require_version("WebKit2", "4.1")
        from gi.repository import WebKit2

        return (
            WebKit2.get_major_version(),
            WebKit2.get_minor_version(),
            WebKit2.get_micro_version(),
        )
    except Exception:
        return None


def detect_environment(
    env=None,
    drm_root=Path("/sys/class/drm"),
    nvidia_version_path=Path("/proc/driver/nvidia/version"),
    webkit_version=None,
):
    env = os.environ if env is None else env

    session = env.get("XDG_SESSION_TYPE", "").strip().lower()
    if session not in ("wayland", "x11"):
        if env.get("WAYLAND_DISPLAY"):
            session = "wayland"
        elif env.get("DISPLAY"):
            session = "x11"
        else:
            session = "unknown"

    gpus = read_gpu_devices(drm_root)
    driver_version = read_nvidia_driver_version(nvidia_version_path)

    if webkit_version is None:
        webkit_version = read_webkit_version()

    return {
        "session_type": session,
        "gpus": gpus,
        "nvidia_driver_version": driver_version,
        "webkit_version": webkit_version,
    }


def select_automatic_mode(environment):
    """
    Zwraca profil wyłącznie dla dwóch wąsko rozpoznanych przypadków.
    Nie stosuje reguł na podstawie samego producenta GPU.
    """
    if len(environment["gpus"]) != 1:
        return "standard"

    gpu = environment["gpus"][0]
    session = environment["session_type"]

    # Potwierdzony przypadek: Intel HD Graphics 630 / Wayland.
    if (
        session == "wayland"
        and gpu["vendor"] == 0x8086
        and gpu["device"] == 0x5912
        and gpu["driver"] == "i915"
    ):
        return "no-compositing"

    # Potwierdzony przypadek: GTX 1660 / X11 /
    # NVIDIA 550.163.01 / WebKitGTK 2.54.3.
    if (
        session == "x11"
        and gpu["vendor"] == 0x10DE
        and gpu["device"] == 0x2184
        and gpu["driver"] == "nvidia"
        and environment["nvidia_driver_version"] == "550.163.01"
        and environment["webkit_version"] == (2, 54, 3)
    ):
        return "no-dmabuf"

    return "standard"


def resolve_mode(settings, environment):
    mode = settings.get("display_mode", "auto")
    if mode == "auto":
        return select_automatic_mode(environment)
    return mode if mode in VALID_MODES else "standard"


def environment_fingerprint(environment):
    return json.dumps(environment, sort_keys=True, separators=(",", ":"))


def is_configuration_confirmed(settings, environment):
    if settings.get("confirmed") is not True:
        return False

    return (
        settings.get("confirmed_fingerprint")
        == environment_fingerprint(environment)
    )


def mark_configuration_confirmed(settings, environment):
    settings["confirmed"] = True
    settings["confirmed_fingerprint"] = environment_fingerprint(environment)


def build_child_environment(base_environment, mode):
    """Usuwa odziedziczone flagi i ustawia najwyżej jedną."""
    if mode not in VALID_MODES or mode == "auto":
        raise ValueError("Wymagany jest konkretny tryb renderowania")

    child_env = dict(base_environment)
    child_env.pop("WEBKIT_DISABLE_COMPOSITING_MODE", None)
    child_env.pop("WEBKIT_DISABLE_DMABUF_RENDERER", None)

    if mode == "no-compositing":
        child_env["WEBKIT_DISABLE_COMPOSITING_MODE"] = "1"
    elif mode == "no-dmabuf":
        child_env["WEBKIT_DISABLE_DMABUF_RENDERER"] = "1"

    return child_env


def describe_environment(environment):
    session = environment["session_type"]
    gpus = environment["gpus"]

    if not gpus:
        gpu_text = "Nie wykryto GPU"
    else:
        names = []
        for gpu in gpus:
            vendor = gpu["vendor"]
            device = gpu["device"]
            if vendor == 0x8086:
                name = "Intel"
            elif vendor == 0x10DE:
                name = "NVIDIA"
            elif vendor == 0x1002:
                name = "AMD"
            else:
                name = f"PCI {vendor:04x}:{device:04x}"
            names.append(f"{name} ({gpu['driver'] or 'brak danych o sterowniku'})")
        gpu_text = ", ".join(names)

    return f"Sesja: {session}\nGrafika: {gpu_text}"


def _get_gtk():
    try:
        import gi

        gi.require_version("Gtk", "3.0")
        from gi.repository import Gtk

        result = Gtk.init_check([])
        initialized = result[0] if isinstance(result, tuple) else result
        return Gtk if initialized else None
    except Exception:
        return None


def show_startup_notice():
    message = (
        "Kicia Graf automatycznie dobiera ustawienia graficzne.\n\n"
        "Jeżeli wystąpią problemy z wyświetlaniem, takie jak biały ekran, "
        "czarne prostokąty, brak ikon lub miganie obrazu, zamknij aplikację "
        "i uruchom w terminalu:\n\n"
        "kicia-graf --display-settings\n\n"
        "W otwartym oknie możesz wybrać inny tryb graficzny."
    )

    Gtk = _get_gtk()
    if Gtk is None:
        if sys.stdin.isatty():
            print("\nKICIA GRAF — INFORMACJA\n")
            print(message)
            input("\nNaciśnij Enter, aby kontynuować...")
            return True
        return False

    dialog = Gtk.MessageDialog(
        None,
        Gtk.DialogFlags.MODAL,
        Gtk.MessageType.INFO,
        Gtk.ButtonsType.OK,
        "Kicia Graf — informacja o wyświetlaniu",
    )
    dialog.format_secondary_text(message)
    dialog.run()
    dialog.destroy()
    return True


def ask_display_quality():
    Gtk = _get_gtk()
    if Gtk is None:
        if not sys.stdin.isatty():
            return False
        answer = input(
            "\nCzy obraz był wyświetlany prawidłowo? [t/N]: "
        ).strip().lower()
        return answer in ("t", "tak", "y", "yes")

    dialog = Gtk.MessageDialog(
        None,
        Gtk.DialogFlags.MODAL,
        Gtk.MessageType.QUESTION,
        Gtk.ButtonsType.YES_NO,
        "Czy obraz był wyświetlany prawidłowo?",
    )
    dialog.format_secondary_text(
        "Wybierz TAK, jeżeli okno, ikony i elementy graficzne "
        "wyświetlały się poprawnie.\n"
        "Wybierz NIE, jeżeli występował biały ekran, czarne prostokąty, "
        "brak ikon lub miganie obrazu."
    )
    response = dialog.run()
    dialog.destroy()
    return response == Gtk.ResponseType.YES


def choose_display_mode(current_mode, environment):
    Gtk = _get_gtk()

    if Gtk is None:
        if not sys.stdin.isatty():
            return None

        print("\nKICIA GRAF — USTAWIENIA WYŚWIETLANIA")
        print(describe_environment(environment))
        modes = list(VALID_MODES)
        for index, mode in enumerate(modes, 1):
            suffix = " (obecny)" if mode == current_mode else ""
            print(f"{index}. {MODE_LABELS[mode]}{suffix}")
        print("0. Anuluj")

        try:
            choice = input("Wybierz tryb: ").strip()
            if choice == "0":
                return None
            return modes[int(choice) - 1] if 1 <= int(choice) <= len(modes) else None
        except (ValueError, EOFError):
            return None

    dialog = Gtk.Dialog(
        title="Kicia Graf — ustawienia wyświetlania",
        flags=Gtk.DialogFlags.MODAL,
    )
    dialog.add_button("Anuluj", Gtk.ResponseType.CANCEL)
    dialog.add_button("Zapisz", Gtk.ResponseType.OK)

    content = dialog.get_content_area()
    label = Gtk.Label(
        label=(
            "Wybierz tryb renderowania.\n"
            "Automatyczny dobór jest zalecany.\n\n"
            + describe_environment(environment)
        )
    )
    label.set_xalign(0)
    content.pack_start(label, False, False, 10)

    combo = Gtk.ComboBoxText()
    for mode in VALID_MODES:
        combo.append(mode, MODE_LABELS[mode])
    combo.set_active_id(current_mode if current_mode in VALID_MODES else "auto")
    content.pack_start(combo, False, False, 10)

    dialog.show_all()
    response = dialog.run()
    selected = combo.get_active_id() if response == Gtk.ResponseType.OK else None
    dialog.destroy()

    return selected if selected in VALID_MODES else None
