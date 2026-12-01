"""Launcher Kicia Graf dla systemu Windows."""

import sys


def main(arguments=None):
    arguments = list(sys.argv[1:] if arguments is None else arguments)

    if arguments and arguments[0] == "--display-settings":
        print(
            "Konfigurator grafiki Windows nie został jeszcze wdrożony."
        )
        return 2

    from ...__main__ import main as run_application

    run_application()
    return 0
