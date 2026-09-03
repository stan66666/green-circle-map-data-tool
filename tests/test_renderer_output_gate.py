from __future__ import annotations

import json
import subprocess
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
VERIFY_SCRIPT = ROOT / "scripts" / "verify-renderer-output.mjs"


class RendererOutputGateTests(unittest.TestCase):
    def run_gate(self, renderer_root: Path) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            ["node", str(VERIFY_SCRIPT), "--root", str(renderer_root)],
            cwd=ROOT,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )

    def test_accepts_only_assets_reachable_from_current_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            assets = root / "assets"
            assets.mkdir()
            (root / "index.html").write_text(
                '<script src="./assets/app-current.js"></script>', encoding="utf-8"
            )
            (assets / "app-current.js").write_text(
                'const portrait = "portrait-current.png";', encoding="utf-8"
            )
            (assets / "portrait-current.png").write_bytes(b"png")

            result = self.run_gate(root)

            self.assertEqual(result.returncode, 0, result.stderr)
            report = json.loads(result.stdout)
            self.assertEqual(report["assetFileCount"], 2)
            self.assertEqual(report["reachableAssetCount"], 2)

    def test_rejects_stale_hashed_assets(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            assets = root / "assets"
            assets.mkdir()
            (root / "index.html").write_text(
                '<link href="./assets/app-current.css" rel="stylesheet">', encoding="utf-8"
            )
            (assets / "app-current.css").write_text("body {}", encoding="utf-8")
            (assets / "app-old-hash.css").write_text("body {}", encoding="utf-8")

            result = self.run_gate(root)

            self.assertNotEqual(result.returncode, 0)
            self.assertIn("app-old-hash.css", result.stderr)


if __name__ == "__main__":
    unittest.main()
