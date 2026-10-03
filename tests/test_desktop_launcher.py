import os
import subprocess
import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
LAUNCHER = PROJECT_ROOT / "启动绿色循环圈地图工具.vbs"


class DesktopLauncherTests(unittest.TestCase):
    def test_smoke_test_works_from_desktop_directory(self) -> None:
        self.assertTrue(LAUNCHER.is_file(), "桌面静默启动器尚未创建")

        desktop = Path(os.environ["USERPROFILE"]) / "Desktop"
        result = subprocess.run(
            ["cscript.exe", "//nologo", str(LAUNCHER), "/smoke-test"],
            cwd=desktop,
            capture_output=True,
            timeout=15,
            check=False,
        )

        # CScript reports host startup errors in the Windows ANSI code page,
        # even when Python runs with UTF-8 mode enabled.
        diagnostics = (result.stdout + result.stderr).decode("mbcs", errors="replace")
        self.assertEqual(result.returncode, 0, diagnostics)

    def test_launcher_is_self_locating_and_has_no_fixed_project_path(self) -> None:
        self.assertTrue(LAUNCHER.is_file(), "桌面静默启动器尚未创建")
        content = LAUNCHER.read_text(encoding="utf-16")

        self.assertIn("WScript.ScriptFullName", content)
        self.assertIn("shell.CurrentDirectory = root", content)
        self.assertIn("node_modules\\electron\\dist\\electron.exe", content)
        self.assertIn("dist\\electron\\main.js", content)
        self.assertIn("dist\\renderer\\index.html", content)
        self.assertIn("shell.Run commandLine, 1, False", content)
        self.assertNotIn(str(PROJECT_ROOT), content)


if __name__ == "__main__":
    unittest.main()
