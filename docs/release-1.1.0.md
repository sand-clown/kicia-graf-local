# Kicia Graf Local 1.1.0

## Changes

- Added cross-platform architecture for Linux and Windows.
- Added Windows x64 desktop application.
- Added Windows PDF export through Microsoft WebView2.
- Added Windows per-user NSIS installer.
- Added portable Windows package.
- Added platform-specific application settings and project paths.
- Preserved Linux display compatibility manager and PDF export.
- Added automated Linux and Windows tests and packaging workflows.

## Packages

- Debian 13 (trixie), amd64.
- Ubuntu 26.04, amd64.
- Windows 11, x64: NSIS installer and portable package.

## Windows requirements

Microsoft Edge WebView2 Runtime is required.
The installer checks whether the runtime is installed and downloads
the official Microsoft bootstrapper when it is missing.
The portable package requires WebView2 Runtime to be installed separately.

## User data

Projects are stored as local .kic files.
Application settings and project files remain outside the Windows
installation directory. Uninstalling the application does not remove
projects or user settings.
