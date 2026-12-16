#!/usr/bin/env python3

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "check-lesson.py"


def run_check(html: str) -> subprocess.CompletedProcess[str]:
    with tempfile.TemporaryDirectory() as tmpdir:
        lesson = Path(tmpdir) / "lesson.html"
        lesson.write_text(html, encoding="utf-8")
        return subprocess.run(
            [sys.executable, "-B", str(SCRIPT), str(lesson)],
            capture_output=True,
            text=True,
            check=False,
        )


def render_drill_items(items: list[tuple[str, list[str]]]) -> str:
    blocks = []
    for idx, (answer, choices) in enumerate(items, start=1):
        buttons = "\n".join(
            f'<button data-choice="{choice}">{choice}</button>' for choice in choices
        )
        blocks.append(
            f'<article data-drill-item data-item-label="Drill {idx}" data-answer="{answer}">\n'
            f"{buttons}\n"
            f"</article>"
        )
    return "\n".join(blocks)


class DrillIndependenceTests(unittest.TestCase):
    def test_rejects_four_by_four_shared_choice_bijection(self) -> None:
        choices = ["Pod", "Service", "Deployment", "Helm Release"]
        html = (
            '<div data-drill data-label="Layer Drill">\n'
            + render_drill_items(
                [
                    ("Pod", choices),
                    ("Service", choices),
                    ("Deployment", choices),
                    ("Helm Release", choices),
                ]
            )
            + "\n</div>"
        )

        result = run_check(html)

        self.assertEqual(result.returncode, 1)
        self.assertEqual(
            result.stderr,
            "FAIL: lesson.html (1 issue(s))\n"
            "  - [drill-independence] Drill 'Layer Drill': all 4 items share the same 4 choices "
            "with each choice used once; give items distinct choices or sample a shared bank with replacement\n",
        )

    def test_rejects_three_by_three_bijection_even_when_button_order_varies(self) -> None:
        html = (
            '<div data-drill data-label="Order Drill">\n'
            + render_drill_items(
                [
                    ("Pod", ["Pod", "Service", "Ingress"]),
                    ("Service", ["Ingress", "Service", "Pod"]),
                    ("Ingress", ["Service", "Pod", "Ingress"]),
                ]
            )
            + "\n</div>"
        )

        result = run_check(html)

        self.assertEqual(result.returncode, 1)
        self.assertEqual(
            result.stderr,
            "FAIL: lesson.html (1 issue(s))\n"
            "  - [drill-independence] Drill 'Order Drill': all 3 items share the same 3 choices "
            "with each choice used once; give items distinct choices or sample a shared bank with replacement\n",
        )

    def test_rejects_standalone_drill_items_forming_bijection(self) -> None:
        choices = ["Pod", "Service", "Ingress"]
        html = render_drill_items(
            [
                ("Pod", choices),
                ("Service", choices),
                ("Ingress", choices),
            ]
        )

        result = run_check(html)

        self.assertEqual(result.returncode, 1)
        self.assertEqual(
            result.stderr,
            "FAIL: lesson.html (1 issue(s))\n"
            "  - [drill-independence] Drill 'Drill': all 3 items share the same 3 choices "
            "with each choice used once; give items distinct choices or sample a shared bank with replacement\n",
        )

    def test_allows_two_item_shared_choice_drill(self) -> None:
        choices = ["Deployment", "StatefulSet"]
        html = (
            '<div data-drill data-label="Binary Drill">\n'
            + render_drill_items(
                [
                    ("Deployment", choices),
                    ("StatefulSet", choices),
                ]
            )
            + "\n</div>"
        )

        result = run_check(html)

        self.assertEqual(result.returncode, 0, msg=result.stderr)
        self.assertEqual(result.stderr, "")
        self.assertEqual(result.stdout, "PASS: lesson.html (0 local links, 2 drill items)\n")

    def test_allows_binary_shared_choice_drill_with_three_items(self) -> None:
        choices = ["Deployment", "StatefulSet"]
        html = (
            '<div data-drill data-label="Three Binary Items">\n'
            + render_drill_items(
                [
                    ("Deployment", choices),
                    ("StatefulSet", choices),
                    ("Deployment", choices),
                ]
            )
            + "\n</div>"
        )

        result = run_check(html)

        self.assertEqual(result.returncode, 0, msg=result.stderr)
        self.assertEqual(result.stderr, "")
        self.assertEqual(result.stdout, "PASS: lesson.html (0 local links, 3 drill items)\n")

    def test_allows_per_item_distinct_choice_sets(self) -> None:
        html = (
            '<div data-drill data-label="Scenario Drill">\n'
            + render_drill_items(
                [
                    ("Pod", ["Pod", "Service", "ConfigMap"]),
                    ("PVC", ["StatefulSet", "PVC", "StorageClass"]),
                    ("Ingress", ["EndpointSlice", "Service", "Ingress"]),
                ]
            )
            + "\n</div>"
        )

        result = run_check(html)

        self.assertEqual(result.returncode, 0, msg=result.stderr)
        self.assertEqual(result.stderr, "")
        self.assertEqual(result.stdout, "PASS: lesson.html (0 local links, 3 drill items)\n")

    def test_allows_shared_choice_bank_sampled_with_replacement(self) -> None:
        choices = ["Pod", "Service", "Deployment", "Helm Release"]
        html = (
            '<div data-drill data-label="With Replacement">\n'
            + render_drill_items(
                [
                    ("Pod", choices),
                    ("Service", choices),
                    ("Pod", choices),
                    ("Deployment", choices),
                ]
            )
            + "\n</div>"
        )

        result = run_check(html)

        self.assertEqual(result.returncode, 0, msg=result.stderr)
        self.assertEqual(result.stderr, "")
        self.assertEqual(result.stdout, "PASS: lesson.html (0 local links, 4 drill items)\n")

    def test_allows_shared_choice_bank_with_extra_distractors(self) -> None:
        choices = ["Pod", "Service", "Deployment", "Helm Release", "ConfigMap"]
        html = (
            '<div data-drill data-label="Larger Bank">\n'
            + render_drill_items(
                [
                    ("Pod", choices),
                    ("Service", choices),
                    ("Deployment", choices),
                    ("Helm Release", choices),
                ]
            )
            + "\n</div>"
        )

        result = run_check(html)

        self.assertEqual(result.returncode, 0, msg=result.stderr)
        self.assertEqual(result.stderr, "")
        self.assertEqual(result.stdout, "PASS: lesson.html (0 local links, 4 drill items)\n")

    def test_skips_bijection_check_when_an_item_has_invalid_answer(self) -> None:
        choices = ["Pod", "Service", "Ingress"]
        html = (
            '<div data-drill data-label="Malformed Drill">\n'
            + render_drill_items(
                [
                    ("Pod", choices),
                    ("Service", choices),
                    ("Ingress", choices),
                    ("Unknown", choices),
                ]
            )
            + "\n</div>"
        )

        result = run_check(html)

        self.assertEqual(result.returncode, 1)
        self.assertEqual(
            result.stderr,
            "FAIL: lesson.html (1 issue(s))\n"
            "  - [drill] 'Drill 4' (line 17): data-answer='Unknown' matched 0 [data-choice] elements (expected 1)\n",
        )

    def test_starter_templates_pass_validator_when_copied_into_workspace(self) -> None:
        templates = SCRIPT.parent.parent / "templates"
        with tempfile.TemporaryDirectory() as tmpdir:
            workspace = Path(tmpdir)
            (workspace / "assets").mkdir()
            (workspace / "lessons").mkdir()
            for asset in ("lesson.css", "nav.js", "practice.js"):
                shutil.copy(templates / asset, workspace / "assets" / asset)
            lesson = workspace / "lessons" / "0001-example.html"
            shutil.copy(templates / "lesson.html", lesson)
            result = subprocess.run(
                [sys.executable, "-B", str(SCRIPT), str(lesson)],
                capture_output=True,
                text=True,
                check=False,
            )

        self.assertEqual(result.returncode, 0, msg=result.stderr)
        self.assertEqual(result.stderr, "")
        self.assertEqual(
            result.stdout,
            "PASS: 0001-example.html (3 local links, 3 drill items, 2 quiz questions, max code line 56/72)\n",
        )


if __name__ == "__main__":
    unittest.main()
