# Kicia Graf Local

Kicia Graf Local is a free desktop application for planning and organizing projects as a graph of modules.

It keeps project structure, descriptions, documentation, code snippets and related files together in one local workspace.

## Screenshots

![Main workspace](screenshots/main-workspace.png)

*The project workspace with its graph and properties panel.*

![Module details](screenshots/module-details.png)

*Module descriptions, change history and attachments.*

![Project view](screenshots/project-view.png)

*Project organization and planning view.*

## Features

- Create, open, edit and save local `.kic` project files.
- Organize projects in a configurable local folder.
- Manage modules, descriptions, documentation and attachments.
- Import native Kicia Graf project JSON with validation and preview.
- Built-in application guide.
- Polish and English interface.
- Print/export the graph and Kanban board to PDF.
- Local operation without an online account or hosted application backend.

Project files are stored locally in `~/KiciaGraf` by default. On Linux, application settings are stored under `$XDG_CONFIG_HOME/kicia-graf/` (default: `~/.config/kicia-graf/`). On Windows, settings are stored under `%APPDATA%/kicia-graf/`. Linux display compatibility settings are stored separately in `display-settings.json`.

## Supported platforms

Debian 13 (trixie, amd64) and Ubuntu 26.04 (amd64): Debian package. Windows 11 (x64): NSIS installer and portable package.

## Requirements

On Debian-based systems, the application uses Python and [pywebview](https://github.com/r0x0r/pywebview). Install the runtime dependency:

```bash
sudo apt update
sudo apt install python3-webview
```

## Running from source

From the project root directory:

```bash
python3 -m app.launcher
```

Use the system Python and distribution packages. A global `pip` installation is not required.

## Installation

Download the appropriate package for your operating system from the [latest stable release](https://github.com/sand-clown/kicia-graf-local/releases/latest).

Install it with `sudo apt install ./kicia-graf-local_1.1.0_amd64.deb`.
For Windows 11 x64, see [Windows installation instructions](docs/windows-installation.md).


## Display compatibility

Kicia Graf automatically selects a graphics rendering profile based on the
available display session, GPU and driver information. Unknown configurations
use standard rendering.

If visual problems occur, close the application and run
`kicia-graf --display-settings` in a terminal.

The native settings window lets you select another rendering mode.
See [display troubleshooting](docs/display-troubleshooting.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Kicia Graf Local is released under the [MIT License](LICENSE). Copyright (c) 2026 sand-clown.

Third-party components remain subject to their own licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Project and contact

- GitHub: [sand-clown](https://github.com/sand-clown)
- Email: [sand-clown@niebieskiekran.pl](mailto:sand-clown@niebieskiekran.pl)
