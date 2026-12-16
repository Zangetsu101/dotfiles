#!/usr/bin/env python3
"""Deterministic validator for teach workspace lesson HTML files.

Uses Python's html.parser (no fragile tag regexes) to check:
1. Local file links (<link>, <script>, <a>, <img>, <source>, <iframe>) and same-page #id anchors.
2. Code block (<pre>) line lengths within a readable max width for inline frames.
3. Optional semantic quiz/drill annotations when present:
   - Quizzes: [data-question] containing [data-correct="true"|"false"] options
     (checks exact word-count parity, char-length balance, and varied answer slots).
   - Drills: [data-drill-item data-answer="..."] containing [data-choice="..."]
     (checks matching answer, varied answer slots, and 1-to-1 choice bijections).
"""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote

SKIP_LINK_PREFIXES = (
    "http://",
    "https://",
    "//",
    "mailto:",
    "tel:",
    "javascript:",
    "data:",
    "blob:",
    "file:",
)

VOID_TAGS = {
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
}

IMPLICIT_CLOSE_GROUPS: dict[str, set[str]] = {
    "li": {"li"},
    "p": {"p"},
    "option": {"option"},
    "dt": {"dt", "dd"},
    "dd": {"dt", "dd"},
    "tr": {"tr"},
    "td": {"td", "th"},
    "th": {"td", "th"},
}


@dataclass
class Node:
    tag: str
    attrs: dict[str, str]
    line: int
    children: list[Node] = field(default_factory=list)
    ordered_content: list[Node | str] = field(default_factory=list)

    def classes(self) -> set[str]:
        return set(self.attrs.get("class", "").split())

    def has_attr(self, name: str) -> bool:
        return name in self.attrs

    def iter_descendants(self):
        for child in self.children:
            yield child
            yield from child.iter_descendants()

    def text_content(
        self, skip_classes: set[str] | None = None, skip_attrs: set[str] | None = None
    ) -> str:
        parts: list[str] = []
        self._collect_text(parts, skip_classes or set(), skip_attrs or set())
        return "".join(parts)

    def _collect_text(
        self, parts: list[str], skip_classes: set[str], skip_attrs: set[str]
    ) -> None:
        if skip_classes and (self.classes() & skip_classes):
            return
        if skip_attrs and any(a in self.attrs for a in skip_attrs):
            return
        for item in self.ordered_content:
            if isinstance(item, str):
                parts.append(item)
            else:
                item._collect_text(parts, skip_classes, skip_attrs)


class DOMBuilder(HTMLParser):
    """Build a lightweight DOM tree preserving exact text order and line numbers."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.root = Node(tag="#document", attrs={}, line=1)
        self._stack: list[Node] = [self.root]

    def _maybe_close_implicit(self, tag_l: str) -> None:
        closers = IMPLICIT_CLOSE_GROUPS.get(tag_l)
        if not closers:
            return
        if len(self._stack) > 1 and self._stack[-1].tag in closers:
            self._stack.pop()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_l = tag.lower()
        self._maybe_close_implicit(tag_l)
        attr_dict = {k.lower(): ("" if v is None else v) for k, v in attrs}
        node = Node(tag=tag_l, attrs=attr_dict, line=self.getpos()[0])
        parent = self._stack[-1]
        parent.children.append(node)
        parent.ordered_content.append(node)
        if tag_l not in VOID_TAGS:
            self._stack.append(node)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_l = tag.lower()
        self._maybe_close_implicit(tag_l)
        attr_dict = {k.lower(): ("" if v is None else v) for k, v in attrs}
        node = Node(tag=tag_l, attrs=attr_dict, line=self.getpos()[0])
        parent = self._stack[-1]
        parent.children.append(node)
        parent.ordered_content.append(node)

    def handle_endtag(self, tag: str) -> None:
        tag_l = tag.lower()
        for idx in range(len(self._stack) - 1, 0, -1):
            if self._stack[idx].tag == tag_l:
                del self._stack[idx:]
                break

    def handle_data(self, data: str) -> None:
        self._stack[-1].ordered_content.append(data)


def is_local_link(href: str) -> bool:
    s = href.strip()
    if not s or s.startswith("#"):
        return False
    return not s.lower().startswith(SKIP_LINK_PREFIXES)


def normalize_ws(text: str) -> str:
    return " ".join(text.split())


def is_correct_option(node: Node) -> bool:
    if not node.has_attr("data-correct"):
        return False
    val = node.attrs["data-correct"].strip().lower()
    return val in ("true", "")


def check_slot_variation(
    kind: str,
    label: str,
    slots: list[int],
    max_slot_share: float,
    failures: list[str],
) -> None:
    n = len(slots)
    if n < 2:
        return
    counts = Counter(slots)
    top_slot, top_count = counts.most_common(1)[0]
    one_based = [s + 1 for s in slots]
    if len(counts) == 1:
        failures.append(
            f"[positions] {kind} '{label}': all {n} items place the correct answer in slot #{top_slot + 1}"
        )
    elif n >= 4 and (top_count / n) > max_slot_share:
        failures.append(
            f"[positions] {kind} '{label}': slot #{top_slot + 1} holds {top_count}/{n} "
            f"({top_count / n:.0%}) correct answers (max {max_slot_share:.0%}); slots={one_based}"
        )


def check_drill_independence(
    group_label: str,
    choice_sets: list[frozenset[str]],
    answers: list[str],
    failures: list[str],
) -> None:
    n = len(answers)
    if n < 3:
        return
    unique_choice_sets = set(choice_sets)
    if len(unique_choice_sets) != 1:
        return
    shared_choices = next(iter(unique_choice_sets))
    if len(shared_choices) == n and set(answers) == shared_choices:
        failures.append(
            f"[drill-independence] Drill '{group_label}': all {n} items share the same {n} choices "
            f"with each choice used once; give items distinct choices or sample a shared bank with replacement"
        )


def validate_drill_items(
    items: list[Node],
    group_label: str,
    failures: list[str],
) -> list[int]:
    slots: list[int] = []
    choice_sets: list[frozenset[str]] = []
    answers: list[str] = []
    for i_idx, item in enumerate(items, start=1):
        i_label = item.attrs.get("data-item-label") or f"{group_label} #{i_idx}"
        expected = item.attrs.get("data-answer", "").strip()
        choices = [n for n in item.iter_descendants() if n.has_attr("data-choice")]
        if not expected:
            failures.append(f"[drill] '{i_label}' (line {item.line}) is missing data-answer")
        if len(choices) < 2:
            failures.append(
                f"[drill] '{i_label}' (line {item.line}) has {len(choices)} [data-choice] elements (need >= 2)"
            )
        if expected:
            matching = [
                idx for idx, btn in enumerate(choices) if btn.attrs.get("data-choice") == expected
            ]
            if len(matching) != 1:
                failures.append(
                    f"[drill] '{i_label}' (line {item.line}): data-answer={expected!r} "
                    f"matched {len(matching)} [data-choice] elements (expected 1)"
                )
            else:
                slots.append(matching[0])
                choice_sets.append(
                    frozenset(btn.attrs.get("data-choice", "").strip() for btn in choices)
                )
                answers.append(expected)
    if len(answers) == len(items):
        check_drill_independence(group_label, choice_sets, answers, failures)
    return slots


def validate_quiz_questions(
    questions: list[Node],
    max_char_ratio: float,
    failures: list[str],
) -> list[int]:
    slots: list[int] = []
    for q_idx, question in enumerate(questions, start=1):
        q_label = question.attrs.get("data-q-label") or f"Q{q_idx}"
        options = [n for n in question.iter_descendants() if n.has_attr("data-correct")]
        if len(options) < 2:
            failures.append(
                f"[quiz] '{q_label}' (line {question.line}) has {len(options)} [data-correct] options (need >= 2)"
            )
            continue

        correct_indices = [idx for idx, opt in enumerate(options) if is_correct_option(opt)]
        if len(correct_indices) != 1:
            failures.append(
                f"[quiz] '{q_label}' (line {question.line}) has {len(correct_indices)} "
                f'options with data-correct="true" (expected 1)'
            )
        else:
            slots.append(correct_indices[0])

        word_counts: list[int] = []
        char_counts: list[int] = []
        summaries: list[str] = []
        for o_idx, opt in enumerate(options):
            text = normalize_ws(
                opt.text_content(
                    skip_classes={"quiz-letter", "option-letter"},
                    skip_attrs={"data-option-label"},
                )
            )
            words = len(text.split()) if text else 0
            chars = len(text)
            word_counts.append(words)
            char_counts.append(chars)
            letter = chr(ord("A") + o_idx)
            summaries.append(f"{letter}={words}w/{chars}c")

        if len(set(word_counts)) > 1:
            failures.append(
                f"[quiz-words] '{q_label}' (line {question.line}): unequal option word counts: "
                + ", ".join(summaries)
            )

        min_c = min(char_counts)
        max_c = max(char_counts)
        if min_c == 0 or ((max_c - min_c) > 4 and (max_c / min_c) > max_char_ratio):
            ratio_str = "inf" if min_c == 0 else f"{max_c / min_c:.2f}x"
            failures.append(
                f"[quiz-chars] '{q_label}' (line {question.line}): unbalanced option char lengths "
                f"({ratio_str} > {max_char_ratio:.2f}x): " + ", ".join(summaries)
            )
    return slots


def validate_lesson(
    lesson_path: Path,
    max_code_line: int = 72,
    max_char_ratio: float = 1.45,
    max_slot_share: float = 0.65,
) -> tuple[list[str], dict[str, int]]:
    if not lesson_path.is_file():
        return [f"Lesson file not found: {lesson_path}"], {}

    lesson_path = lesson_path.resolve()
    base_dir = lesson_path.parent
    try:
        source = lesson_path.read_text(encoding="utf-8")
    except (OSError, ValueError) as exc:
        return [f"Could not read {lesson_path}: {exc}"], {}

    builder = DOMBuilder()
    builder.feed(source)
    builder.close()
    root = builder.root

    failures: list[str] = []
    stats = {
        "drill_items": 0,
        "quiz_questions": 0,
        "local_links": 0,
        "code_blocks": 0,
        "max_code_len": 0,
    }

    doc_ids = {n.attrs["id"] for n in root.iter_descendants() if n.attrs.get("id")}

    # 1. Local file links (<link href>, <script src>, <a href>, <img/source/iframe src>) & #id anchors
    for node in root.iter_descendants():
        attr_name = None
        require_file = False
        if node.tag in ("link", "a") and "href" in node.attrs:
            attr_name = "href"
            require_file = node.tag == "link"
        elif node.tag in ("script", "img", "source", "iframe") and "src" in node.attrs:
            attr_name = "src"
            require_file = node.tag != "iframe"
        if attr_name is None:
            continue

        raw_ref = node.attrs[attr_name].strip()
        if raw_ref.startswith("#") and len(raw_ref) > 1:
            frag = unquote(raw_ref[1:])
            if frag not in doc_ids:
                failures.append(
                    f"[links] line {node.line}: <{node.tag} {attr_name}={raw_ref!r}> "
                    f"anchor id #{frag} not found in document"
                )
            continue

        if not is_local_link(raw_ref):
            continue

        stats["local_links"] += 1
        clean = unquote(raw_ref.split("#", 1)[0].split("?", 1)[0])
        if not clean:
            continue
        target = (base_dir / clean).resolve()
        ok = target.is_file() if require_file else target.exists()
        if not ok:
            failures.append(
                f"[links] line {node.line}: <{node.tag} {attr_name}={raw_ref!r}> target not found ({target})"
            )

    # 2. Drills ([data-drill-item], grouped by optional [data-drill] containers + lesson-wide)
    drills = [n for n in root.iter_descendants() if n.has_attr("data-drill")]
    seen_drill_ids: set[int] = set()
    all_drill_slots: list[int] = []
    for d_idx, drill in enumerate(drills, start=1):
        d_label = drill.attrs.get("data-label") or f"Drill #{d_idx}"
        items = [n for n in drill.iter_descendants() if n.has_attr("data-drill-item")]
        seen_drill_ids.update(id(n) for n in items)
        stats["drill_items"] += len(items)
        slots = validate_drill_items(items, d_label, failures)
        all_drill_slots.extend(slots)
        check_slot_variation("Drill", d_label, slots, max_slot_share, failures)

    standalone_drills = [
        n
        for n in root.iter_descendants()
        if n.has_attr("data-drill-item") and id(n) not in seen_drill_ids
    ]
    if standalone_drills:
        stats["drill_items"] += len(standalone_drills)
        all_drill_slots.extend(validate_drill_items(standalone_drills, "Drill", failures))
    if len(drills) != 1 or standalone_drills:
        check_slot_variation("Drills", "all drills", all_drill_slots, max_slot_share, failures)

    # 3. Quizzes ([data-question], grouped by optional [data-quiz] containers + lesson-wide)
    quizzes = [n for n in root.iter_descendants() if n.has_attr("data-quiz")]
    seen_question_ids: set[int] = set()
    all_quiz_slots: list[int] = []
    for qz_idx, quiz in enumerate(quizzes, start=1):
        qz_label = quiz.attrs.get("data-label") or f"Quiz #{qz_idx}"
        questions = [n for n in quiz.iter_descendants() if n.has_attr("data-question")]
        seen_question_ids.update(id(n) for n in questions)
        stats["quiz_questions"] += len(questions)
        slots = validate_quiz_questions(questions, max_char_ratio, failures)
        all_quiz_slots.extend(slots)
        check_slot_variation("Quiz", qz_label, slots, max_slot_share, failures)

    standalone_questions = [
        n
        for n in root.iter_descendants()
        if n.has_attr("data-question") and id(n) not in seen_question_ids
    ]
    if standalone_questions:
        stats["quiz_questions"] += len(standalone_questions)
        all_quiz_slots.extend(
            validate_quiz_questions(standalone_questions, max_char_ratio, failures)
        )
    if len(quizzes) != 1 or standalone_questions:
        check_slot_variation("Quizzes", "all quizzes", all_quiz_slots, max_slot_share, failures)

    # 4. Code block line length (<pre>)
    pre_nodes = [n for n in root.iter_descendants() if n.tag == "pre"]
    stats["code_blocks"] = len(pre_nodes)
    for b_idx, pre in enumerate(pre_nodes, start=1):
        code_text = pre.text_content()
        for l_idx, line_text in enumerate(code_text.splitlines(), start=1):
            line_len = len(line_text)
            if line_len > stats["max_code_len"]:
                stats["max_code_len"] = line_len
            if line_len > max_code_line:
                failures.append(
                    f"[code-width] block #{b_idx} (HTML line {pre.line}, code line {l_idx}): "
                    f"{line_len} chars > {max_code_line}: {line_text}"
                )

    return failures, stats


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate a teach lesson HTML file before previewing or rendering.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Opt-in semantic annotations (no template or CSS classes required):\n"
            '  Quizzes: [data-question] with [data-correct="true"|"false"] options\n'
            '  Drills:  [data-drill-item data-answer="..."] with [data-choice="..."] options'
        ),
    )
    parser.add_argument("lesson", type=Path, help="Path to the workspace lesson HTML file.")
    parser.add_argument(
        "--max-code-line",
        type=int,
        default=72,
        help="Maximum allowed characters per line inside <pre> blocks (default: 72).",
    )
    parser.add_argument(
        "--max-char-ratio",
        type=float,
        default=1.45,
        help="Maximum allowed max/min character ratio across options in a quiz question (default: 1.45).",
    )
    parser.add_argument(
        "--max-slot-share",
        type=float,
        default=0.65,
        help="Maximum fraction of items allowed in the same correct-answer slot for 4+ items (default: 0.65).",
    )
    args = parser.parse_args(argv)

    failures, stats = validate_lesson(
        lesson_path=args.lesson,
        max_code_line=args.max_code_line,
        max_char_ratio=args.max_char_ratio,
        max_slot_share=args.max_slot_share,
    )

    if failures:
        print(f"FAIL: {args.lesson.name} ({len(failures)} issue(s))", file=sys.stderr)
        for msg in failures:
            print(f"  - {msg}", file=sys.stderr)
        return 1

    parts = [f"{stats['local_links']} local links"]
    if stats["drill_items"]:
        parts.append(f"{stats['drill_items']} drill items")
    if stats["quiz_questions"]:
        parts.append(f"{stats['quiz_questions']} quiz questions")
    if stats["code_blocks"]:
        parts.append(f"max code line {stats['max_code_len']}/{args.max_code_line}")
    print(f"PASS: {args.lesson.name} ({', '.join(parts)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
