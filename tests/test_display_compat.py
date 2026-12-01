import json
import os
import tempfile
import unittest
from pathlib import Path

from app.display_compat import (
    VALID_MODES,
    build_child_environment,
    detect_environment,
    environment_fingerprint,
    get_settings_path,
    is_configuration_confirmed,
    load_settings,
    mark_configuration_confirmed,
    resolve_mode,
    save_settings,
    select_automatic_mode,
)


class DisplayCompatibilityTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.drm = self.root / "drm"
        self.drm.mkdir()
        self.nvidia_version = self.root / "nvidia-version"

    def tearDown(self):
        self.temp.cleanup()

    def add_gpu(self, vendor, device, driver, card="card0"):
        device_dir = self.drm / card / "device"
        device_dir.mkdir(parents=True)
        (device_dir / "vendor").write_text(
            f"0x{vendor:04x}\n", encoding="ascii"
        )
        (device_dir / "device").write_text(
            f"0x{device:04x}\n", encoding="ascii"
        )
        driver_dir = self.root / "drivers" / driver
        driver_dir.mkdir(parents=True, exist_ok=True)
        (device_dir / "driver").symlink_to(
            driver_dir, target_is_directory=True
        )

    def detect(self, session, webkit=(2, 52, 6)):
        return detect_environment(
            env={"XDG_SESSION_TYPE": session},
            drm_root=self.drm,
            nvidia_version_path=self.nvidia_version,
            webkit_version=webkit,
        )

    def test_xdg_config_home_is_used(self):
        path = get_settings_path(
            {"XDG_CONFIG_HOME": str(self.root / "config")},
            home=self.root,
        )
        self.assertEqual(
            path, self.root / "config" / "kicia-graf" / "display-settings.json"
        )

    def test_relative_xdg_config_home_falls_back_to_home_config(self):
        path = get_settings_path(
            {"XDG_CONFIG_HOME": "relative-config"},
            home=self.root,
        )
        self.assertEqual(
            path,
            self.root / ".config" / "kicia-graf" / "display-settings.json",
        )

    def test_missing_settings_use_safe_defaults(self):
        settings = load_settings(self.root / "missing.json")
        self.assertEqual(settings["display_mode"], "auto")
        self.assertFalse(settings["confirmed"])
        self.assertFalse(settings["startup_notice_shown"])

    def test_invalid_settings_mode_falls_back_to_auto(self):
        path = self.root / "settings.json"
        path.write_text(
            json.dumps({"display_mode": "unknown", "confirmed": True}),
            encoding="utf-8",
        )
        settings = load_settings(path)
        self.assertEqual(settings["display_mode"], "auto")
        self.assertFalse(settings["confirmed"])

    def test_settings_are_saved_atomically_with_private_permissions(self):
        path = self.root / "config" / "display-settings.json"
        save_settings(path, {"display_mode": "no-dmabuf"})
        self.assertEqual(load_settings(path)["display_mode"], "no-dmabuf")
        if os.name == "posix":
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(path.parent.stat().st_mode & 0o777, 0o700)

    def test_existing_settings_directory_permissions_are_preserved(self):
        directory = self.root / "existing-config" / "kicia-graf"
        directory.mkdir(parents=True)
        directory.chmod(0o755)
        path = directory / "display-settings.json"

        save_settings(path, {"display_mode": "standard"})

        self.assertEqual(load_settings(path)["display_mode"], "standard")
        if os.name == "posix":
            self.assertEqual(directory.stat().st_mode & 0o777, 0o755)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_invalid_mode_cannot_be_saved(self):
        with self.assertRaises(ValueError):
            save_settings(
                self.root / "settings.json",
                {"display_mode": "unsafe"},
            )

    def test_intel_hd630_wayland_selects_no_compositing(self):
        self.add_gpu(0x8086, 0x5912, "i915")
        environment = self.detect("wayland")
        self.assertEqual(
            select_automatic_mode(environment), "no-compositing"
        )

    def test_intel_hd630_x11_uses_standard_mode(self):
        self.add_gpu(0x8086, 0x5912, "i915")
        environment = self.detect("x11")
        self.assertEqual(select_automatic_mode(environment), "standard")

    def test_amd_x11_uses_standard_mode(self):
        self.add_gpu(0x1002, 0x747E, "amdgpu")
        environment = self.detect("x11")
        self.assertEqual(select_automatic_mode(environment), "standard")

    def test_nvidia_confirmed_combination_selects_no_dmabuf(self):
        self.add_gpu(0x10DE, 0x2184, "nvidia")
        self.nvidia_version.write_text(
            "NVRM version: NVIDIA UNIX x86_64 Kernel Module 550.163.01\n",
            encoding="utf-8",
        )
        environment = detect_environment(
            env={"XDG_SESSION_TYPE": "x11"},
            drm_root=self.drm,
            nvidia_version_path=self.nvidia_version,
            webkit_version=(2, 54, 3),
        )
        self.assertEqual(select_automatic_mode(environment), "no-dmabuf")

    def test_nvidia_different_webkit_version_uses_standard_mode(self):
        self.add_gpu(0x10DE, 0x2184, "nvidia")
        self.nvidia_version.write_text(
            "NVRM version: NVIDIA UNIX x86_64 Kernel Module 550.163.01\n",
            encoding="utf-8",
        )
        environment = detect_environment(
            env={"XDG_SESSION_TYPE": "x11"},
            drm_root=self.drm,
            nvidia_version_path=self.nvidia_version,
            webkit_version=(2, 52, 6),
        )
        self.assertEqual(select_automatic_mode(environment), "standard")

    def test_nvidia_different_driver_uses_standard_mode(self):
        self.add_gpu(0x10DE, 0x2184, "nvidia")
        self.nvidia_version.write_text(
            "NVRM version: NVIDIA UNIX x86_64 Kernel Module 555.10.01\n",
            encoding="utf-8",
        )
        environment = detect_environment(
            env={"XDG_SESSION_TYPE": "x11"},
            drm_root=self.drm,
            nvidia_version_path=self.nvidia_version,
            webkit_version=(2, 54, 3),
        )
        self.assertEqual(select_automatic_mode(environment), "standard")

    def test_multiple_gpus_fall_back_to_standard(self):
        self.add_gpu(0x8086, 0x5912, "i915", card="card0")
        self.add_gpu(0x1002, 0x747E, "amdgpu", card="card1")
        environment = self.detect("wayland")
        self.assertEqual(select_automatic_mode(environment), "standard")

    def test_unknown_session_uses_standard_mode(self):
        environment = {
            "session_type": "unknown",
            "gpus": [{"vendor": 0x8086, "device": 0x5912, "driver": "i915"}],
            "nvidia_driver_version": None,
            "webkit_version": (2, 54, 3),
        }
        self.assertEqual(select_automatic_mode(environment), "standard")

    def test_manual_mode_overrides_automatic_selection(self):
        environment = {
            "session_type": "wayland",
            "gpus": [],
            "nvidia_driver_version": None,
            "webkit_version": None,
        }
        self.assertEqual(
            resolve_mode({"display_mode": "no-dmabuf"}, environment),
            "no-dmabuf",
        )

    def test_auto_mode_uses_detected_profile(self):
        self.add_gpu(0x8086, 0x5912, "i915")
        environment = self.detect("wayland")
        self.assertEqual(
            resolve_mode({"display_mode": "auto"}, environment),
            "no-compositing",
        )

    def test_environment_variables_are_mutually_exclusive(self):
        base = {
            "PATH": "/usr/bin",
            "WEBKIT_DISABLE_COMPOSITING_MODE": "1",
            "WEBKIT_DISABLE_DMABUF_RENDERER": "1",
        }

        for mode in VALID_MODES:
            if mode == "auto":
                continue
            child = build_child_environment(base, mode)
            active = [
                key for key in (
                    "WEBKIT_DISABLE_COMPOSITING_MODE",
                    "WEBKIT_DISABLE_DMABUF_RENDERER",
                ) if child.get(key) == "1"
            ]
            expected = {
                "standard": [],
                "no-compositing": ["WEBKIT_DISABLE_COMPOSITING_MODE"],
                "no-dmabuf": ["WEBKIT_DISABLE_DMABUF_RENDERER"],
            }[mode]
            self.assertEqual(active, expected)

    def test_auto_cannot_be_passed_as_final_child_mode(self):
        with self.assertRaises(ValueError):
            build_child_environment({}, "auto")

    def test_confirmation_is_bound_to_detected_environment(self):
        environment = {
            "session_type": "x11",
            "gpus": [{"vendor": 0x1002, "device": 0x747E, "driver": "amdgpu"}],
            "nvidia_driver_version": None,
            "webkit_version": (2, 52, 6),
        }
        settings = {"display_mode": "standard", "confirmed": False}
        mark_configuration_confirmed(settings, environment)

        self.assertTrue(is_configuration_confirmed(settings, environment))

        changed = dict(environment)
        changed["session_type"] = "wayland"
        self.assertFalse(is_configuration_confirmed(settings, changed))

    def test_unconfirmed_configuration_is_never_accepted(self):
        environment = {
            "session_type": "x11",
            "gpus": [],
            "nvidia_driver_version": None,
            "webkit_version": None,
        }
        settings = {
            "display_mode": "standard",
            "confirmed": False,
            "confirmed_fingerprint": environment_fingerprint(environment),
        }
        self.assertFalse(is_configuration_confirmed(settings, environment))


if __name__ == "__main__":
    unittest.main()
