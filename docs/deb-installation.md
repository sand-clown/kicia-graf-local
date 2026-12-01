# Installing Kicia Graf Local from a Debian package

The Debian package targets Debian 13 (trixie) and Ubuntu 26.04, amd64.

## Install

Download kicia-graf-local_1.1.0_amd64.deb.

Open a terminal in the download directory and run:

sudo apt install ./kicia-graf-local_1.1.0_amd64.deb

## Start

Start Kicia Graf Local from the desktop applications menu or run:

kicia-graf

## Change graphics mode

Close the application and run:

kicia-graf --display-settings

Select a rendering mode and save the settings. Start Kicia Graf again.

## Remove

To remove the application while keeping user configuration and project files:

sudo apt remove kicia-graf-local

User settings and .kic project files are not stored in the application
installation directory.
