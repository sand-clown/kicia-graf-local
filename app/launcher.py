"""Wspólny punkt uruchamiania Kicia Graf."""

import sys


def main(arguments=None):
    arguments = list(sys.argv[1:] if arguments is None else arguments)

    if sys.platform.startswith("linux"):
        from .platforms.linux.launcher import main as platform_main

    elif sys.platform == "win32":
        from .platforms.windows.launcher import main as platform_main

    else:
        print(f"Nieobsługiwany system: {sys.platform}", file=sys.stderr)
        return 2

    return platform_main(arguments)


if __name__ == "__main__":
    raise SystemExit(main())
