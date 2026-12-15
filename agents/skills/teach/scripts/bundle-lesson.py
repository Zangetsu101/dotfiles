#!/usr/bin/env python3
"""Bundle a workspace lesson HTML file into a self-contained HTML file.

Inlines local <link rel="stylesheet" href="..."> and <script src="..."> assets
relative to the lesson file and rewrites local media / CSS url() references so
the output renders cleanly from a temp path in inline frames or standalone.

Prints the absolute output path to stdout.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import html
import mimetypes
import os
import re
import sys
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote

REMOTE_PREFIXES = ("http://", "https://", "//", "data:", "blob:", "mailto:", "tel:", "javascript:")

INLINE_FRAME_RESET_CSS = """\
/* Generic inline frame reset (preserves host theme & html gutter) */
html,
body {
  background: transparent !important;
  height: auto !important;
  min-height: 0 !important;
}

body {
  margin: 0 !important;
  padding: 0 !important;
}

[data-course-nav] {
  display: none !important;
}

pre {
  max-width: 100%;
  overflow-x: auto;
}
"""

CSS_URL_RE = re.compile(r"url\(\s*(?P<quote>['\"]?)(?P<url>[^)'\"]+)(?P=quote)\s*\)", re.IGNORECASE)
FORBIDDEN_INLINE_HEIGHT_RE = re.compile(
    r"(?:^|[},;\s])(?:html|body)[^{]*\{[^}]*(?:height\s*:\s*100%|\d+(?:\.\d+)?(?:d|l|s)?vh\b)",
    re.IGNORECASE,
)


def is_local_ref(ref: str | None) -> bool:
    if not ref:
        return False
    stripped = ref.strip()
    if not stripped or stripped.startswith("#"):
        return False
    return not stripped.lower().startswith(REMOTE_PREFIXES)


def resolve_local_path(base_dir: Path, ref: str) -> Path:
    clean = unquote(ref.split("#", 1)[0].split("?", 1)[0])
    return (base_dir / clean).resolve()


def to_data_uri(asset: Path) -> str:
    mime, _ = mimetypes.guess_type(str(asset))
    mime = mime or "application/octet-stream"
    encoded = base64.b64encode(asset.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def escape_style(css: str) -> str:
    return re.sub(r"</style", r"<\\/style", css, flags=re.IGNORECASE)


def escape_script(js: str) -> str:
    return re.sub(r"</script", r"<\\/script", js, flags=re.IGNORECASE)


def format_attrs(attrs: list[tuple[str, str | None]], skip: set[str]) -> str:
    parts: list[str] = []
    for k, v in attrs:
        kl = k.lower()
        if kl in skip:
            continue
        if v is None:
            parts.append(f" {k}")
        else:
            parts.append(f' {k}="{html.escape(v, quote=True)}"')
    return "".join(parts)


def rewrite_css_urls(css: str, css_dir: Path, mode: str, warnings: list[str]) -> str:
    def _replace(match: re.Match[str]) -> str:
        raw_url = match.group("url").strip()
        if not is_local_ref(raw_url):
            return match.group(0)
        asset = resolve_local_path(css_dir, raw_url)
        if not asset.is_file():
            warnings.append(f"CSS url({raw_url!r}) target not found ({asset})")
            return match.group(0)
        if mode == "standalone":
            return f'url("{to_data_uri(asset)}")'
        return f'url("{asset}")'

    return CSS_URL_RE.sub(_replace, css)


class AssetLocator(HTMLParser):
    """Locate local stylesheets, scripts, media tags, and structural offsets."""

    def __init__(self, source: str) -> None:
        super().__init__(convert_charrefs=True)
        self.source = source
        self.line_starts = self._compute_line_starts(source)
        self.assets: list[dict] = []
        self.doctype_end: int | None = None
        self.html_open_end: int | None = None
        self.head_open_end: int | None = None
        self.head_close_offset: int | None = None
        self.body_close_offset: int | None = None
        self._pending_script: dict | None = None

    @staticmethod
    def _compute_line_starts(source: str) -> list[int]:
        starts = [0]
        idx = source.find("\n")
        while idx != -1:
            starts.append(idx + 1)
            idx = source.find("\n", idx + 1)
        return starts

    def _offset(self, pos: tuple[int, int]) -> int:
        line, col = pos
        return self.line_starts[line - 1] + col

    def handle_decl(self, decl: str) -> None:
        if decl.lower().startswith("doctype") and self.doctype_end is None:
            start = self._offset(self.getpos())
            close = self.source.find(">", start)
            if close != -1:
                self.doctype_end = close + 1

    def _record_start(
        self, tag: str, attrs: list[tuple[str, str | None]], self_closing: bool
    ) -> None:
        tag_l = tag.lower()
        raw = self.get_starttag_text() or ""
        start = self._offset(self.getpos())
        end = start + len(raw)
        attr_map = {k.lower(): v for k, v in attrs}

        if tag_l == "html" and self.html_open_end is None:
            self.html_open_end = end
        elif tag_l == "head" and self.head_open_end is None:
            self.head_open_end = end
        elif tag_l == "link":
            rel = (attr_map.get("rel") or "").lower().split()
            href = attr_map.get("href")
            if "stylesheet" in rel and is_local_ref(href):
                self.assets.append(
                    {"kind": "css", "start": start, "end": end, "ref": href, "attrs": attrs}
                )
        elif tag_l == "script":
            src = attr_map.get("src")
            if is_local_ref(src):
                info = {
                    "kind": "js",
                    "start": start,
                    "end": end,
                    "ref": src,
                    "defer": "defer" in attr_map,
                    "attrs": attrs,
                }
                if self_closing:
                    self.assets.append(info)
                else:
                    self._pending_script = info
        elif tag_l in ("img", "source") and is_local_ref(attr_map.get("src")):
            self.assets.append(
                {
                    "kind": "media",
                    "tag": tag,
                    "attr": "src",
                    "start": start,
                    "end": end,
                    "ref": attr_map["src"],
                    "attrs": attrs,
                    "self_closing": self_closing,
                }
            )
        elif tag_l == "video" and is_local_ref(attr_map.get("poster")):
            self.assets.append(
                {
                    "kind": "media",
                    "tag": tag,
                    "attr": "poster",
                    "start": start,
                    "end": end,
                    "ref": attr_map["poster"],
                    "attrs": attrs,
                    "self_closing": self_closing,
                }
            )

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._record_start(tag, attrs, self_closing=False)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._record_start(tag, attrs, self_closing=True)

    def handle_endtag(self, tag: str) -> None:
        tag_l = tag.lower()
        start = self._offset(self.getpos())
        close_end = self.source.find(">", start)
        end = close_end + 1 if close_end != -1 else start

        if tag_l == "script" and self._pending_script is not None:
            info = self._pending_script
            self._pending_script = None
            info["end"] = end
            self.assets.append(info)
        elif tag_l == "head" and self.head_close_offset is None:
            self.head_close_offset = start
        elif tag_l == "body" and self.body_close_offset is None:
            self.body_close_offset = start


def build_style_tag(href: str, css_text: str, attrs: list[tuple[str, str | None]]) -> str:
    kept = format_attrs(attrs, skip={"rel", "href", "as", "crossorigin", "integrity"})
    safe_ref = html.escape(href, quote=True)
    return f'<style{kept} data-inlined-from="{safe_ref}">\n{escape_style(css_text)}\n</style>'


def build_script_tag(src: str, js_text: str, attrs: list[tuple[str, str | None]]) -> str:
    kept = format_attrs(attrs, skip={"src", "defer", "async", "crossorigin", "integrity"})
    safe_src = html.escape(src, quote=True)
    return f'<script{kept} data-inlined-from="{safe_src}">\n{escape_script(js_text)}\n</script>'


def build_media_tag(item: dict, new_ref: str) -> str:
    target_attr = item["attr"]
    rebuilt_attrs = [
        (k, new_ref if k.lower() == target_attr else v) for k, v in item["attrs"]
    ]
    attr_str = format_attrs(rebuilt_attrs, skip=set())
    slash = " /" if item["self_closing"] else ""
    return f"<{item['tag']}{attr_str}{slash}>"


def default_output_path(lesson_path: Path, mode: str) -> Path:
    digest = hashlib.sha256(f"{lesson_path.resolve()}::{mode}".encode()).hexdigest()[:10]
    uid = os.getuid() if hasattr(os, "getuid") else "user"
    out_dir = Path(tempfile.gettempdir()) / f"teach-bundles-{uid}"
    out_dir.mkdir(parents=True, exist_ok=True)
    suffix = "-inline" if mode == "inline" else "-standalone"
    return out_dir / f"{lesson_path.stem}{suffix}-{digest}.html"


def bundle_lesson(
    lesson_path: Path,
    out_path: Path | None = None,
    mode: str = "inline",
    inline_css_path: Path | None = None,
    use_inline_reset: bool = True,
) -> tuple[Path, list[str]]:
    if not lesson_path.is_file():
        raise FileNotFoundError(f"Lesson file not found: {lesson_path}")

    lesson_path = lesson_path.resolve()
    base_dir = lesson_path.parent
    source = lesson_path.read_text(encoding="utf-8")

    locator = AssetLocator(source)
    locator.feed(source)
    locator.close()

    resolved_edits: list[tuple[int, int, str]] = []
    deferred_tags: list[str] = []
    inlined_css_dirs: list[Path] = []
    missing: list[str] = []
    warnings: list[str] = []
    last_css_end: int | None = None

    for item in locator.assets:
        start, end, ref = item["start"], item["end"], item["ref"]
        if item["kind"] == "css":
            asset = resolve_local_path(base_dir, ref)
            if not asset.is_file():
                missing.append(f"stylesheet {ref!r} -> {asset}")
                continue
            inlined_css_dirs.append(asset.parent)
            css = asset.read_text(encoding="utf-8")
            if mode == "inline" and FORBIDDEN_INLINE_HEIGHT_RE.search(css):
                warnings.append(
                    f"{ref} sets vh or height:100% on html/body (inline frames reject or loop on this)"
                )
            css = rewrite_css_urls(css, asset.parent, mode, warnings)
            tag = build_style_tag(ref, css, item["attrs"])
            resolved_edits.append((start, end, tag))
            last_css_end = end
        elif item["kind"] == "js":
            asset = resolve_local_path(base_dir, ref)
            if not asset.is_file():
                missing.append(f"script {ref!r} -> {asset}")
                continue
            js = asset.read_text(encoding="utf-8")
            tag = build_script_tag(ref, js, item["attrs"])
            if item["defer"]:
                resolved_edits.append((start, end, ""))
                deferred_tags.append(tag)
            else:
                resolved_edits.append((start, end, tag))
        elif item["kind"] == "media":
            asset = resolve_local_path(base_dir, ref)
            if not asset.is_file():
                warnings.append(f"<{item['tag']} {item['attr']}={ref!r}> target not found ({asset})")
                continue
            new_ref = to_data_uri(asset) if mode == "standalone" else str(asset)
            resolved_edits.append((start, end, build_media_tag(item, new_ref)))

    if missing:
        raise FileNotFoundError("Missing local assets:\n  - " + "\n  - ".join(missing))

    head_injections: list[str] = []
    if mode == "inline":
        if use_inline_reset:
            head_injections.append(
                f'<style data-teach-inline-reset="true">\n{INLINE_FRAME_RESET_CSS}</style>'
            )

        custom_css_file: Path | None = None
        if inline_css_path is not None:
            custom_css_file = inline_css_path.resolve()
            if not custom_css_file.is_file():
                raise FileNotFoundError(f"Inline CSS file not found: {custom_css_file}")
        else:
            candidates = [d / "inline.css" for d in inlined_css_dirs]
            candidates.append(base_dir.parent / "assets" / "inline.css")
            for candidate in candidates:
                if candidate.is_file():
                    custom_css_file = candidate
                    break

        if custom_css_file is not None:
            custom_css = rewrite_css_urls(
                custom_css_file.read_text(encoding="utf-8"),
                custom_css_file.parent,
                mode,
                warnings,
            )
            safe_name = html.escape(custom_css_file.name, quote=True)
            head_injections.append(
                f'<style data-inlined-from="{safe_name}">\n'
                f"{escape_style(custom_css)}\n</style>"
            )

    if head_injections:
        block = "\n" + "\n".join(head_injections) + "\n"
        insert_at = (
            locator.head_close_offset
            if locator.head_close_offset is not None
            else (
                last_css_end
                if last_css_end is not None
                else (
                    locator.head_open_end
                    if locator.head_open_end is not None
                    else (
                        locator.html_open_end
                        if locator.html_open_end is not None
                        else (locator.doctype_end if locator.doctype_end is not None else 0)
                    )
                )
            )
        )
        resolved_edits.append((insert_at, insert_at, block))

    if deferred_tags:
        block = "\n" + "\n".join(deferred_tags) + "\n"
        insert_at = (
            locator.body_close_offset if locator.body_close_offset is not None else len(source)
        )
        resolved_edits.append((insert_at, insert_at, block))

    resolved_edits.sort(key=lambda item: (item[0], item[1]), reverse=True)
    output = source
    for start, end, replacement in resolved_edits:
        output = output[:start] + replacement + output[end:]

    target = out_path.resolve() if out_path else default_output_path(lesson_path, mode)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(output, encoding="utf-8")
    return target, warnings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Bundle a teach lesson HTML file with its local CSS/JS into a single self-contained file."
    )
    parser.add_argument("lesson", type=Path, help="Path to the workspace lesson HTML file.")
    parser.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Output HTML path (defaults to a deterministic per-user path in the system temp dir).",
    )
    parser.add_argument(
        "--mode",
        choices=("inline", "standalone"),
        default="inline",
        help="inline (default): transparent frame reset & absolute media paths; standalone: portable single file.",
    )
    parser.add_argument(
        "--inline-css",
        type=Path,
        default=None,
        help="Optional workspace inline CSS override file (auto-discovers assets/inline.css if present).",
    )
    parser.add_argument(
        "--no-inline-reset",
        action="store_true",
        help=(
            "Skip the inline frame reset (transparent html/body, hidden "
            "[data-course-nav], scrollable <pre>)."
        ),
    )
    args = parser.parse_args(argv)

    if args.mode == "standalone" and (args.inline_css is not None or args.no_inline_reset):
        print(
            "WARNING: --inline-css and --no-inline-reset have no effect in --mode standalone.",
            file=sys.stderr,
        )

    try:
        out_path, warnings = bundle_lesson(
            lesson_path=args.lesson,
            out_path=args.out,
            mode=args.mode,
            inline_css_path=args.inline_css,
            use_inline_reset=not args.no_inline_reset,
        )
    except (FileNotFoundError, OSError, ValueError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    for warn in warnings:
        print(f"WARNING: {warn}", file=sys.stderr)
    print(str(out_path))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
