"""Wybór backendu eksportu PDF dla systemu operacyjnego."""

import sys


def export_pdf(api, html, filename="KiciaGraf.pdf", viewport_width=1600):
    if sys.platform.startswith("linux"):
        from .linux.pdf import export_pdf as backend
        return backend(api, html, filename, viewport_width)

    if sys.platform == "win32":
        from .windows.pdf import export_pdf as backend
        return backend(api, html, filename, viewport_width)

    return api._error(
        RuntimeError(f"Nieobsługiwany system: {sys.platform}")
    )
