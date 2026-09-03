import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
STYLES_ROOT = ROOT / "src" / "app" / "styles"


class InteractionMotionSystemTests(unittest.TestCase):
    def test_unified_motion_system_is_the_final_polish_layer(self) -> None:
        polish = (STYLES_ROOT / "theme-polish.css").read_text(encoding="utf-8")

        self.assertIn("@import './interaction-motion-system.css';", polish)
        self.assertFalse((STYLES_ROOT / "theme-premium-interactions.css").exists())
        self.assertTrue(polish.rstrip().endswith("@import './interaction-motion-system.css';"))

    def test_interaction_transitions_use_shared_motion_tokens(self) -> None:
        hardcoded_transition = re.compile(
            r"transition(?:-duration)?\s*:[^;{}]*\b\d+ms\b",
            re.IGNORECASE | re.MULTILINE,
        )
        violations: list[str] = []

        for path in sorted(STYLES_ROOT.glob("*.css")):
            content = path.read_text(encoding="utf-8")
            if hardcoded_transition.search(content):
                violations.append(path.name)

        self.assertEqual([], violations)

    def test_motion_system_defines_accessible_modes_and_semantic_durations(self) -> None:
        content = (STYLES_ROOT / "interaction-motion-system.css").read_text(encoding="utf-8")

        for token in (
            "--motion-duration-press",
            "--motion-duration-fast",
            "--motion-duration-base",
            "--motion-duration-panel",
            "--motion-ease-standard",
            "--motion-ease-enter",
        ):
            self.assertIn(token, content)

        self.assertIn("html[data-motion='reduced']", content)
        self.assertIn("@media (prefers-reduced-motion: reduce)", content)

    def test_motion_contract_covers_project_controls_and_state_changes(self) -> None:
        content = (STYLES_ROOT / "interaction-motion-system.css").read_text(encoding="utf-8")

        for selector in (
            ".app-shell.app-shell button:hover:not(:disabled)",
            ".app-shell.app-shell tbody tr > *",
            "button[aria-pressed='true']",
            "button[aria-selected='true']",
            "button[aria-expanded='true']",
            ".motion-value-changed",
            ".is-motion-keyboard-pressed",
        ):
            self.assertIn(selector, content)


if __name__ == "__main__":
    unittest.main()
