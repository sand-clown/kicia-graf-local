import os
import time
import sys
import subprocess
import signal
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.platforms.linux import launcher
from app.display_compat import (
    DEFAULT_SETTINGS,
    environment_fingerprint,
    load_settings,
    save_settings,
)


class FakeProcess:
    pid = 12345

    def __init__(self, return_code=0):
        self.return_code = return_code

    def wait(self, timeout=None):
        return self.return_code

    def poll(self):
        return self.return_code


@unittest.skipUnless(os.name == "posix", "Testy launchera Linux")
class LauncherTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.settings_path = Path(self.temp.name) / "display-settings.json"
        self.environment = {
            "session_type": "x11",
            "gpus": [{"vendor": 0x1002, "device": 0x747E, "driver": "amdgpu"}],
            "nvidia_driver_version": None,
            "webkit_version": (2, 52, 6),
        }

    def tearDown(self):
        self.temp.cleanup()

    def test_run_application_starts_isolated_child_process(self):
        process = FakeProcess(0)
        with patch.object(launcher.subprocess, "Popen", return_value=process) as popen:
            with patch.object(launcher, "_terminate_process_group") as cleanup:
                result = launcher.run_application([], {"PATH": "/usr/bin"})

        self.assertEqual(result, 0)
        cleanup.assert_called_once_with(process)
        kwargs = popen.call_args.kwargs
        self.assertTrue(kwargs["start_new_session"])
        self.assertEqual(kwargs["env"], {"PATH": "/usr/bin"})
        self.assertEqual(kwargs["cwd"], launcher.PROJECT_ROOT)

    def test_process_group_cleanup_terminates_remaining_children(self):
        process = FakeProcess(0)

        with patch.object(launcher.os, "killpg") as killpg:
            with patch.object(
                launcher, "_process_group_exists", side_effect=[True, False]
            ):
                with patch.object(launcher.time, "sleep"):
                    launcher._terminate_process_group(process, grace_seconds=1)

        killpg.assert_called_once_with(process.pid, signal.SIGTERM)
        self.assertEqual(process.wait(), 0)

    def test_process_group_cleanup_kills_unresponsive_children(self):
        process = FakeProcess(0)

        with patch.object(launcher.os, "killpg") as killpg:
            with patch.object(
                launcher, "_process_group_exists", return_value=True
            ):
                with patch.object(
                    launcher.time, "monotonic", side_effect=[0.0, 2.0]
                ):
                    with patch.object(launcher.time, "sleep"):
                        launcher._terminate_process_group(
                            process, grace_seconds=1
                        )

        self.assertEqual(
            [call.args[1] for call in killpg.call_args_list],
            [signal.SIGTERM, signal.SIGKILL],
        )

    def test_process_group_cleanup_kills_real_orphaned_child(self):
        marker = Path(self.temp.name) / "orphan-survived"

        child_code = (
            "import signal,time,pathlib;"
            "signal.signal(signal.SIGTERM, signal.SIG_IGN);"
            "time.sleep(0.8);"
            f"pathlib.Path({str(marker)!r}).write_text('alive')"
        )
        parent_code = (
            "import subprocess,sys,time;"
            f"subprocess.Popen([sys.executable, '-c', {child_code!r}]);"
            "time.sleep(0.15)"
        )

        process = subprocess.Popen(
            [sys.executable, "-c", parent_code],
            start_new_session=True,
        )
        self.assertEqual(process.wait(timeout=5), 0)

        launcher._terminate_process_group(process, grace_seconds=0.1)

        time.sleep(1.0)
        self.assertFalse(marker.exists())

    def test_failed_application_is_not_confirmed(self):
        with patch.object(launcher, "get_settings_path", return_value=self.settings_path):
            with patch.object(launcher, "show_startup_notice", return_value=True):
                with patch.object(launcher, "detect_environment", return_value=self.environment):
                    with patch.object(launcher, "run_application", return_value=1):
                        with patch.object(launcher, "ask_display_quality") as ask:
                            result = launcher.main([])

        self.assertEqual(result, 1)
        ask.assert_not_called()
        settings = load_settings(self.settings_path)
        self.assertFalse(settings["confirmed"])
        self.assertTrue(settings["startup_notice_shown"])

    def test_successful_first_run_can_confirm_configuration(self):
        with patch.object(launcher, "get_settings_path", return_value=self.settings_path):
            with patch.object(launcher, "show_startup_notice", return_value=True):
                with patch.object(launcher, "detect_environment", return_value=self.environment):
                    with patch.object(launcher, "run_application", return_value=0):
                        with patch.object(launcher, "ask_display_quality", return_value=True):
                            result = launcher.main([])

        self.assertEqual(result, 0)
        settings = load_settings(self.settings_path)
        self.assertTrue(settings["confirmed"])
        self.assertEqual(
            settings["confirmed_fingerprint"],
            environment_fingerprint(self.environment),
        )

    def test_confirmed_unchanged_configuration_is_not_asked_again(self):
        settings = DEFAULT_SETTINGS.copy()
        settings.update({
            "display_mode": "standard",
            "confirmed": True,
            "confirmed_fingerprint": environment_fingerprint(self.environment),
            "startup_notice_shown": True,
        })
        save_settings(self.settings_path, settings)

        with patch.object(launcher, "get_settings_path", return_value=self.settings_path):
            with patch.object(launcher, "detect_environment", return_value=self.environment):
                with patch.object(launcher, "run_application", return_value=0):
                    with patch.object(launcher, "ask_display_quality") as ask:
                        result = launcher.main([])

        self.assertEqual(result, 0)
        ask.assert_not_called()

    def test_no_answer_changes_mode_and_restarts_application(self):
        with patch.object(launcher, "get_settings_path", return_value=self.settings_path):
            with patch.object(launcher, "show_startup_notice", return_value=True):
                with patch.object(launcher, "detect_environment", return_value=self.environment):
                    with patch.object(launcher, "run_application", side_effect=[0, 0]) as run:
                        with patch.object(launcher, "ask_display_quality", side_effect=[False, True]):
                            with patch.object(launcher, "choose_display_mode", return_value="no-dmabuf"):
                                result = launcher.main([])

        self.assertEqual(result, 0)
        self.assertEqual(run.call_count, 2)
        settings = load_settings(self.settings_path)
        self.assertEqual(settings["display_mode"], "no-dmabuf")
        self.assertTrue(settings["confirmed"])


if __name__ == "__main__":
    unittest.main()
