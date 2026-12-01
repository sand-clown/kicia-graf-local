# Display Compatibility Manager

## Purpose

The Display Compatibility Manager selects WebKitGTK rendering settings
before the Kicia Graf application process starts.

The manager runs outside the WebKitGTK interface. Its native configuration
window uses GTK.

## Environment detection

The manager detects:

- display session: Wayland or X11;
- graphics devices exposed through Linux DRM;
- PCI vendor and device identifiers;
- available kernel graphics driver names;
- NVIDIA driver version, when available;
- WebKitGTK version, when available.

Detection does not require installing additional hardware utilities.

## Automatic profiles

Automatic selection uses conservative hardware and software matching.

| Configuration | Selected mode |
|---|---|
| Intel HD Graphics 630, PCI 8086:5912, i915, Wayland | no-compositing |
| NVIDIA GTX 1660, PCI 10DE:2184, nvidia, X11, driver 550.163.01, WebKitGTK 2.54.3 | no-dmabuf |
| Other, incomplete or ambiguous configuration | standard |

The GPU manufacturer alone is never sufficient to select a compatibility mode.

Unknown configurations use standard rendering.

## Rendering modes

- auto: select a known profile or use standard rendering.
- standard: use default WebKitGTK rendering settings.
- no-compositing: set WEBKIT_DISABLE_COMPOSITING_MODE=1.
- no-dmabuf: set WEBKIT_DISABLE_DMABUF_RENDERER=1.

The launcher removes inherited values of both variables before applying
the selected mode. It never activates both variables together.

## User settings

Settings are stored separately from project files:

$XDG_CONFIG_HOME/kicia-graf/display-settings.json

If XDG_CONFIG_HOME is not set, the default is:

~/.config/kicia-graf/display-settings.json

The settings file is private to the current user. No administrator privileges
are required.

## Confirmation

A configuration is confirmed only after the application exits normally
and the user answers that the image was displayed correctly.

The confirmation is bound to the detected environment fingerprint.
A changed environment requires confirmation again.

An abnormal exit, signal or interrupted process does not confirm the mode.

When the user reports a display problem, the launcher opens the native mode
selector and can restart the application using the selected mode.

## Manual configuration

Close Kicia Graf and run:

kicia-graf --display-settings

The user can choose automatic selection, standard rendering, no-compositing
or no-dmabuf.

Choosing automatic selection restores automatic profile detection.

## Scope

The manager does not modify system-wide graphics configuration.
It does not change settings belonging to other users.
It does not alter project files.
