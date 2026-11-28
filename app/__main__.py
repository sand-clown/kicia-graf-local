"""Uruchamianie Kicia Graf jako lokalnej aplikacji desktopowej."""

from pathlib import Path

import webview

from .desktop_api import DesktopAPI
from .session import ProjectSession


def main():
    project_root = Path(__file__).resolve().parent.parent
    index_file = project_root / "static" / "index.html"

    if not index_file.is_file():
        raise FileNotFoundError(
            f"Nie znaleziono pliku interfejsu: {index_file}"
        )

    session = ProjectSession()
    api = DesktopAPI(session=session)

    window = webview.create_window(
        title="Kicia Graf",
        url=index_file.as_uri(),
        js_api=api,
        width=1440,
        height=900,
        min_size=(1024, 700),
    )

    # Adapter potrzebuje okna do natywnych dialogów plików.
    api._window = window

    webview.start(debug=False)


if __name__ == "__main__":
    main()
