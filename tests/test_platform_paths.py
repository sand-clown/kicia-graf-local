import os
import unittest
from pathlib import Path, PureWindowsPath

from app.platforms.paths import (
    get_config_dir,
    get_default_projects_dir,
)


class PlatformPathsTests(unittest.TestCase):

    @unittest.skipUnless(os.name == "posix", "Test ścieżek Linux")
    def test_linux_xdg_config_home(self):
        result = get_config_dir(
            environ={"XDG_CONFIG_HOME": "/custom/config"},
            home="/home/user",
            os_name="posix",
        )
        self.assertEqual(result, Path("/custom/config/kicia-graf"))

    @unittest.skipUnless(os.name == "posix", "Test ścieżek Linux")
    def test_linux_default_config_home(self):
        result = get_config_dir(
            environ={},
            home="/home/user",
            os_name="posix",
        )
        self.assertEqual(result, Path("/home/user/.config/kicia-graf"))

    @unittest.skipUnless(os.name == "posix", "Test ścieżek Linux")
    def test_relative_xdg_config_home_is_ignored(self):
        result = get_config_dir(
            environ={"XDG_CONFIG_HOME": "relative/config"},
            home="/home/user",
            os_name="posix",
        )
        self.assertEqual(result, Path("/home/user/.config/kicia-graf"))

    def test_windows_appdata(self):
        result = get_config_dir(
            environ={"APPDATA": r"C:\Users\User\AppData\Roaming"},
            home=r"C:\Users\User",
            os_name="nt",
        )
        self.assertEqual(
            PureWindowsPath(str(result)),
            PureWindowsPath(r"C:\Users\User\AppData\Roaming\kicia-graf"),
        )

    def test_windows_appdata_fallback(self):
        result = get_config_dir(
            environ={},
            home=r"C:\Users\User",
            os_name="nt",
        )
        self.assertEqual(
            PureWindowsPath(str(result)),
            PureWindowsPath(r"C:\Users\User\AppData\Roaming\kicia-graf"),
        )

    def test_default_projects_directory(self):
        result = get_default_projects_dir(home="/home/user")
        self.assertEqual(result, Path("/home/user/KiciaGraf"))


if __name__ == "__main__":
    unittest.main()
