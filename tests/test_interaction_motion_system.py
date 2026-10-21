import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
STYLES_ROOT = ROOT / "src" / "app" / "styles"


def active_styles():
    """Follow actual imports, instead of asserting a retired theme file exists."""
    seen = set()
    def visit(path):
        if path in seen:
            return
        seen.add(path)
        content = path.read_text(encoding="utf-8")
        for relative in re.findall(r"@import\s+['\"]([^'\"]+)['\"]", content):
            visit((path.parent / relative).resolve())
    visit((ROOT / "src/app/styles.css").resolve())
    return {path: path.read_text(encoding="utf-8") for path in seen}


class InteractionMotionSystemTests(unittest.TestCase):
    def test_unified_motion_system_is_the_final_polish_layer(self) -> None:
        entry = (ROOT / "src/app/styles.css").read_text(encoding="utf-8")
        styles = active_styles()
        self.assertGreaterEqual(len(styles), 10)
        self.assertIn((STYLES_ROOT / "final-ui-polish.css").resolve(), styles)
        self.assertIn((STYLES_ROOT / "motion-accessibility.css").resolve(), styles)
        # The accepted final themes append presentation rules after the shared
        # motion layer. Its contract is inclusion after the base polish layer;
        # reduced/off behavior is verified below and in the Electron checks.
        self.assertLess(entry.index("@import './styles/final-ui-polish.css';"),
                        entry.index("@import './styles/motion-accessibility.css';"))

    def test_interaction_transitions_use_shared_motion_tokens(self) -> None:
        # Three-theme redesign (2ac60a7) intentionally introduced theme-specific
        # durations. The live contract is that every referenced shared token
        # resolves, including defaults outside anime/technology scopes.
        content = "\n".join(active_styles().values())
        referenced = set(re.findall(r"var\((--motion-[\w-]+)", content))
        defined = set(re.findall(r"(--motion-[\w-]+)\s*:", content))
        self.assertGreater(len(referenced), 6)
        self.assertEqual(set(), referenced - defined)
        defaults = (STYLES_ROOT / "motion-accessibility.css").read_text(encoding="utf-8").split("}", 1)[0]
        self.assertTrue(defaults.lstrip().split(":root", 1)[1].lstrip().startswith("{"))
        for token in ("press", "fast", "base", "panel", "instant"):
            self.assertRegex(defaults, rf"--motion-duration-{token}:\s*\d+ms;")

    def test_motion_system_defines_accessible_modes_and_semantic_durations(self) -> None:
        content = (STYLES_ROOT / "motion-accessibility.css").read_text(encoding="utf-8")

        for token in (
            "--motion-duration-press",
            "--motion-duration-fast",
            "--motion-duration-base",
            "--motion-duration-panel",
            "--motion-ease-standard",
            "--motion-ease-enter",
        ):
            self.assertIn(token, content)

        self.assertIn(".app-shell:is([data-motion='reduced'], [data-motion='off'])", content)
        self.assertIn("@media (prefers-reduced-motion: reduce)", content)
        modes = re.findall(r"\{([^{}]*animation:\s*none[^{}]*)\}", content)
        # The consolidated themes need higher-specificity overrides as well as
        # the global portal/default rules. Every tier keeps the same contract.
        self.assertGreaterEqual(len(modes), 2)
        for mode in modes:
            self.assertIn("animation: none !important;", mode)
            self.assertIn("transition: none !important;", mode)

    def test_motion_contract_covers_project_controls_and_state_changes(self) -> None:
        content = "\n".join(active_styles().values())

        for selector in (
            "button:hover", "tbody tr", "[aria-pressed='true']",
            "[aria-selected='true']", "[aria-expanded='true']",
            ".is-motion-keyboard-pressed",
        ):
            self.assertIn(selector, content)
        shell = (ROOT / "src/shared/components/AppShell.tsx").read_text(encoding="utf-8")
        binding = re.search(r"(?:const\s+|,)\s*(\w+)\s*=\s*useInterfaceSettingsStore\(state\s*=>\s*state\.motionPreference\)", shell)
        self.assertIsNotNone(binding, 'The motion setting must come from the shared interface store')
        self.assertRegex(shell, rf"data-motion\s*=\s*\{{\s*{re.escape(binding[1])}\s*\}}")
        accessibility = (STYLES_ROOT / "motion-accessibility.css").read_text(encoding="utf-8")
        self.assertIn("*::before", accessibility)
        self.assertIn("*::after", accessibility)
        self.assertIn(".dialog-panel *", accessibility)


if __name__ == "__main__":
    unittest.main()
