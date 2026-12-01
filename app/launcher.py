"""Niezależny od WebKitGTK launcher Kicia Graf."""

from __future__ import annotations

import os
import signal
import subprocess
import time
import sys
from pathlib import Path

from .display_compat import (
    ask_display_quality,
    build_child_environment,
    choose_display_mode,
    detect_environment,
    get_settings_path,
    is_configuration_confirmed,
    load_settings,
    mark_configuration_confirmed,
    resolve_mode,
    save_settings,
    show_startup_notice,
)

PROJECT_ROOT = Path(__file__).resolve().parent.parent


class _StopRequested(Exception):
    def __init__(self, signum):
        self.signum = signum


def _process_group_exists(process_group_id):
    try:
        os.killpg(process_group_id, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def _terminate_process_group(process, grace_seconds=2.0):
    """Kończy całą grupę aplikacji, także osieroconych potomków."""
    process_group_id = process.pid

    try:
        os.killpg(process_group_id, signal.SIGTERM)
    except ProcessLookupError:
        pass

    deadline = time.monotonic() + grace_seconds

    while _process_group_exists(process_group_id):
        if time.monotonic() >= deadline:
            try:
                os.killpg(process_group_id, signal.SIGKILL)
            except ProcessLookupError:
                pass
            break

        process.poll()
        time.sleep(0.05)

    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(process_group_id, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait()


def run_application(arguments, environment):
    command = [sys.executable, "-m", "app", *arguments]
    process = subprocess.Popen(
        command,
        cwd=PROJECT_ROOT,
        env=environment,
        start_new_session=True,
    )

    previous_handlers = {}

    def handle_signal(signum, _frame):
        raise _StopRequested(signum)

    for signum in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        previous_handlers[signum] = signal.signal(signum, handle_signal)

    try:
        return process.wait()
    except _StopRequested as stop:
        return 128 + stop.signum
    except KeyboardInterrupt:
        return 130
    finally:
        try:
            _terminate_process_group(process)
        finally:
            for signum, handler in previous_handlers.items():
                signal.signal(signum, handler)


def configure_display():
    path = get_settings_path()
    settings = load_settings(path)
    environment = detect_environment()

    selected = choose_display_mode(
        settings["display_mode"],
        environment,
    )
    if selected is None:
        return 0

    settings["display_mode"] = selected
    settings["confirmed"] = False
    settings["confirmed_fingerprint"] = None
    save_settings(path, settings)

    print(
        "Zapisano tryb wyświetlania: "
        f"{selected}. Uruchom ponownie Kicia Graf."
    )
    return 0


def main(arguments=None):
    arguments = list(sys.argv[1:] if arguments is None else arguments)

    if arguments and arguments[0] == "--display-settings":
        if len(arguments) != 1:
            print("--display-settings nie przyjmuje dodatkowych argumentów.")
            return 2
        return configure_display()

    settings_path = get_settings_path()
    settings = load_settings(settings_path)

    if not settings["startup_notice_shown"]:
        if show_startup_notice():
            settings["startup_notice_shown"] = True
            save_settings(settings_path, settings)

    while True:
        environment = detect_environment()
        mode = resolve_mode(settings, environment)
        child_environment = build_child_environment(os.environ, mode)

        print(f"Kicia Graf: tryb renderowania = {mode}", flush=True)

        exit_code = run_application(arguments, child_environment)

        # Nie potwierdzamy konfiguracji po awarii lub przerwaniu.
        if exit_code != 0:
            return exit_code

        if is_configuration_confirmed(settings, environment):
            return 0

        if ask_display_quality():
            mark_configuration_confirmed(settings, environment)
            save_settings(settings_path, settings)
            return 0

        # Odpowiedź NIE: wybór innego trybu i ponowne uruchomienie.
        selected = choose_display_mode(
            settings["display_mode"],
            environment,
        )
        if selected is None:
            return 0

        settings["display_mode"] = selected
        settings["confirmed"] = False
        settings["confirmed_fingerprint"] = None
        save_settings(settings_path, settings)
        # Pętla ponownie uruchomi aplikację w wybranym trybie.


if __name__ == "__main__":
    raise SystemExit(main())
