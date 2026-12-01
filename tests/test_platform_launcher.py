import unittest
from unittest.mock import patch

from app import launcher


class PlatformLauncherTests(unittest.TestCase):

    def test_linux_routes_to_linux_launcher(self):
        with patch("app.launcher.sys.platform", "linux"):
            with patch(
                "app.platforms.linux.launcher.main",
                return_value=0,
            ) as backend:
                result = launcher.main(["--test"])

        self.assertEqual(result, 0)
        backend.assert_called_once_with(["--test"])

    def test_windows_routes_to_windows_launcher(self):
        with patch("app.launcher.sys.platform", "win32"):
            with patch(
                "app.platforms.windows.launcher.main",
                return_value=0,
            ) as backend:
                result = launcher.main(["--test"])

        self.assertEqual(result, 0)
        backend.assert_called_once_with(["--test"])

    def test_unknown_platform_is_rejected(self):
        with patch("app.launcher.sys.platform", "freebsd"):
            with patch("sys.stderr") as stderr:
                result = launcher.main([])

        self.assertEqual(result, 2)
        stderr.write.assert_any_call("Nieobsługiwany system: freebsd")


if __name__ == "__main__":
    unittest.main()
