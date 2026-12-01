# Installing Kicia Graf Local on Windows

## Supported system

The Windows distribution targets Windows 11 x64.
The application has been tested on Windows 11 x64.

## System requirement

Microsoft Edge WebView2 Runtime is required for the application interface
and PDF export.

## Installer

1. Download `KiciaGraf-1.1.0-windows-x64-setup.exe` from GitHub Releases.
2. Run the installer.
3. Follow the installation steps.
4. Start Kicia Graf from the Windows Start menu.

The installer performs a per-user installation in:

`%LOCALAPPDATA%\Programs\Kicia Graf`

Administrator privileges are not required.

The installer checks whether WebView2 Runtime is installed. If it is missing,
the official Microsoft WebView2 bootstrapper is executed automatically.

## Portable package

1. Download `KiciaGraf-1.1.0-windows-x64-portable.zip`.
2. Extract the complete archive.
3. Run `KiciaGraf.exe` from the extracted application directory.

The portable package does not install WebView2 Runtime. It must already be
available on the system.

## User data

The default project directory is:

`%USERPROFILE%\KiciaGraf`

Application settings are stored under:

`%APPDATA%\kicia-graf`

Projects and settings are stored outside the installation directory.
Uninstalling Kicia Graf does not remove these user files.

## PDF export

PDF export uses Microsoft Edge WebView2 Runtime.
Choose the destination through the native Windows save dialog.

## Windows security

The Windows executables in this release are not digitally signed.
Smart App Control or organizational application-control policies may block
unsigned applications. Do not disable security protections on a managed
computer to run this package.
