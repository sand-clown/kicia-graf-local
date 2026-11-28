# Kicia Graf Local

Kicia Graf Local is a free desktop application for planning and organizing projects as a graph of modules.

It keeps project structure, descriptions, documentation, code snippets and related files together in one local workspace.

## Features

- Create, open, edit and save local `.kic` project files.
- Organize projects in a configurable local folder.
- Manage modules, descriptions, documentation and attachments.
- Import native Kicia Graf project JSON with validation and preview.
- Built-in application guide.
- Polish and English interface.
- Print/export the graph and Kanban board to PDF.
- Local operation without an online account or hosted application backend.

Project files are stored locally. The default projects directory is `~/KiciaGraf`. Application settings are stored in `~/.config/kicia-graf/settings.json`.

## Supported platforms

Initial distribution targets: Ubuntu 26.04 (amd64) and Debian 13 (trixie, amd64).

## Requirements

The application uses Python and [pywebview](https://github.com/r0x0r/pywebview). Install the runtime dependency on Debian-based systems:

```bash
sudo apt update
sudo apt install python3-webview
```

## Running from source

From the project root directory:

```bash
python3 -m app
```

Use the system Python and distribution packages. A global `pip` installation is not required.

## Installation packages

Installable packages for Ubuntu 26.04 and Debian 13 are planned and are not yet published.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Kicia Graf Local is released under the [MIT License](LICENSE). Copyright (c) 2026 sand-clown.

Third-party components remain subject to their own licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Project and contact

- GitHub: [sand-clown](https://github.com/sand-clown)
- Email: [sand-clown@niebieskiekran.pl](mailto:sand-clown@niebieskiekran.pl)
