---
name: deslop
source: https://github.com/cursor/plugins/blob/main/cursor-team-kit/skills/deslop/SKILL.md
description: "Clean a branch diff before committing. Use when the implement skill calls for it, or when the user asks to deslop or clean up a diff."
---

# Deslop

Inspect every changed hunk against the branch's base commit (the commit before this work) and clean each slop issue introduced in the diff.

## What to clean

- Unused exports, dead code, and unreachable branches
- Redundant checks, defensive guards, or `try`/`catch` blocks abnormal for trusted paths
- Duplicated logic, repeated lookups, or confusing/colliding names
- Unnecessary comments that restate the code or break local style
- Deep nesting that flattens with early returns, or patterns inconsistent with surrounding files

## Rules

- Keep behavior unchanged unless fixing a clear bug.
- Make minimal, focused edits rather than broad rewrites.

Done when every changed hunk has been checked and cleaned (or confirmed clean). Summarize what you removed in 1-2 sentences, or state that the diff was clean.
