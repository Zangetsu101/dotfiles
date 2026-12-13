---
name: code-review
source: https://github.com/mattpocock/skills/tree/main/skills/engineering/code-review
description: "Review committed ranges or staged changes against repository standards, test quality, and the originating spec."
---

Review a committed range or the index against `HEAD` on three independent axes:

- **Standards**: conformity of production code, comments, and commit messages with documented repository standards and the review baseline.
- **Tests**: behavioral coverage, testing standards, and test-smell baseline across the diff.
- **Spec**: fidelity to the originating issue or spec.

When the caller names specific axes, review only those axes, and skip the steps and reviewers of the others.

## Process

### 1. Pin the review scope

If the user requests staged changes or the index against `HEAD`, use staged mode. Otherwise, use the supplied fixed point for a committed review: a commit SHA, branch, tag, `main`, `HEAD~5`, or equivalent. Ask for the scope if absent or ambiguous.

Record the mode and commands for the reviewers:

- **Committed**: resolve the fixed point with `git rev-parse <fixed-point>`. Diff: `git diff <fixed-point>...HEAD`. Commits: `git log <fixed-point>..HEAD --format='%h %s%n%n%b'`.
- **Staged**: diff: `git diff --cached HEAD`. Commit list: `none; uncommitted changes`. Only staged changes are in scope, including staged additions and deletions. Read index contents with `git show :<path>` when inspecting the reviewed version of a file; working-tree contents may include unstaged changes.

In a git worktree (`test -f .git`), sandboxed reviewers cannot follow `.git` into the backing repo: write the diff and commit list to files accessible to the reviewers (such as the session scratch directory) and pass those paths in place of `git` commands.

Confirm the selected diff is non-empty. Stop on a bad ref or empty diff.

### 2. Identify the spec source

If the caller supplies the spec, or says that no spec exists, use that answer and go to step 3.

Look in this order:

1. For committed mode, issue references in the selected commit messages.
2. A path supplied by the user.
3. A file under `docs/`, `specs/`, or `.scratch/` matching the branch or feature.
4. Ask the user where the spec is.

If the user confirms no spec exists, skip the Spec reviewer and report `no spec available`.

### 3. Identify standards sources

Check `~/.agents/CODING_STANDARDS.md` for global coding standards and `~/.agents/TESTING_STANDARDS.md` for global testing standards. Include each if present.

Find the repository documents that govern the changed code:

- Give coding documents, such as `CODING_STANDARDS.md`, to the Standards reviewer.
- Give testing documents, such as `docs/testing.md`, to the Tests reviewer.
- Give a document that covers both kinds of rules, such as `CONTRIBUTING.md` or `AGENTS.md`, to both reviewers, with the scope of each section.

Record each source's absolute path and scope for its reviewer.

### 3a. Collect settled and skipped findings

Earlier rounds can leave findings that are not fixed. Each finding belongs to the axis whose reviewer reported it. For each axis, put each of its findings in one of two lists:

- **Settled**: the user decided not to fix it, or it waits for the user's decision.
- **Skipped**: the caller decided not to fix it.

Record each finding as the finding, the file and hunk, and the reason. Record `none` for an empty list.

For each reviewer, fill this **carry-over rule** with the two lists of its own axis, and put it in that reviewer's prompt:

> Settled findings: `<list or "none">`. Report a settled finding again only when the code that it cites has changed since its round. Skipped findings: `<list or "none">`. Contest a skipped finding when its reason is wrong about the code or the spec. Report each contest under a final `Contested skips` heading, with the finding, its reason, and the evidence that the reason is wrong.

### 4. Dispatch the applicable reviewers

Resolve `standards-review.md`, `tests-review.md`, and `spec-review.md` relative to this skill's directory and pass their absolute paths in the prompts.

Standards reviewer prompt:

> You are the Standards reviewer. Carry out this review directly. Read `<absolute-standards-review-path>` and follow it. Review mode: `<mode>`. File-version instructions: `<instructions from step 1>`. Diff: `<command or file path>`. Commit list: `<command, file path, or "none; uncommitted changes">`. The standards sources and their scopes are: `<absolute paths and scopes, or "none found">`. `<carry-over rule from step 3a>`

Tests reviewer prompt:

> You are the Tests reviewer. Carry out this review directly. Read `<absolute-tests-review-path>` and follow it. File-version instructions: `<instructions from step 1>`. Diff: `<command or file path>`. The testing standards sources and their scopes are: `<absolute paths and scopes, or "none found">`. `<carry-over rule from step 3a>`

Spec reviewer prompt:

> You are the Spec reviewer. Carry out this review directly. Read `<absolute-spec-review-path>` and follow it. File-version instructions: `<instructions from step 1>`. Diff: `<command or file path>`. The originating spec is at `<path>` / has these fetched contents: `<contents>`. `<carry-over rule from step 3a>`

Dispatch the reviewers of the active axes by these rules:

- Always dispatch the Standards reviewer.
- Dispatch the Tests reviewer when the diff touches tests or changes _production logic_. Otherwise, report `no tests or logic changes`.
- Dispatch the Spec reviewer when a spec is available.

Dispatch all applicable reviewers in parallel.

Give each axis its own fresh subagent whose only context is its prompt, so that the reviews stay independent and each judges only the diff and the sources that its prompt names. If you cannot dispatch an independent subagent, stop and report the block to the user rather than reviewing inline.

### 5. Aggregate

Present the returned reports under `## Standards`, `## Tests`, and `## Spec`, verbatim or lightly cleaned. Keep their findings separate and preserve their internal ordering.

End with one line giving the finding count and worst issue within each axis, if any. Do not select a winner across axes.
