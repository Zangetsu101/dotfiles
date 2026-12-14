---
name: code-review
source: https://github.com/mattpocock/skills/tree/main/skills/engineering/code-review
description: "Review a commit range or staged changes. Use when the user asks to review a branch, commits, or the index."
---

Review a committed range or the index against `HEAD` on three independent axes: **Standards**, **Tests**, and **Spec**. An axis is _active_ when the caller names it, or when the caller names no axes.

## Process

### 1. Pin the review scope

Use staged mode when the caller asks to review staged changes or the index. Otherwise, use committed mode with the fixed point that the caller supplies, such as a commit SHA, a branch, `main`, or `HEAD~5`. Ask the user for the scope if it is absent or ambiguous.

- **Committed**: the diff is `<fixed-point>...HEAD`, and the commits are `<fixed-point>..HEAD`. The reviewed files are at `HEAD`.
- **Staged**: the diff is the index against `HEAD`, and no commits are in scope. The reviewed files are in the index.

Give each reviewer a way to read the diff, the commits, and the reviewed version of each changed file. In a git worktree, sandboxed reviewers cannot follow `.git` into the backing repository.

Stop on a bad ref or an empty diff.

### 2. Identify the spec

Skip this step when the Spec axis is not active.

If the caller supplies the spec, or says that no spec exists, use that answer. Otherwise, look in this order:

1. In committed mode, issue references in the commit messages. Fetch the contents of each referenced issue.
2. A file under `docs/`, `specs/`, or `.scratch/` that matches the branch or feature.
3. Ask the user where the spec is.

Record the scope: the part of the spec that the diff implements. Use the scope that the caller supplies, or the full spec when the caller supplies none.

This step is done when you have the spec path or contents with its scope, or when the caller or the user confirms that no spec exists. When no spec exists, report `no spec available` for the Spec axis.

### 3. Identify standards sources

Include the global standards when they exist. Give `~/.agents/CODING_STANDARDS.md` to the Standards reviewer and `~/.agents/TESTING_STANDARDS.md` to the Tests reviewer.

Find the repository documents that govern the changed code:

- Give coding documents, such as `CODING_STANDARDS.md`, to the Standards reviewer.
- Give testing documents, such as `docs/testing.md`, to the Tests reviewer.
- Give a document that covers both kinds of rules, such as `CONTRIBUTING.md` or `AGENTS.md`, to both reviewers, with the scope of each section.

Record the absolute path and the scope of each source.

### 4. Collect the carry-over findings

The caller can pass findings from earlier rounds as two lists for each axis: **settled** findings and **skipped** findings. Record `none` for each list that the caller does not pass.

For each reviewer, fill this **carry-over rule** with the two lists of its own axis:

> Settled findings: `<list or "none">`. Report a settled finding again only when the code that it cites has changed since its round. Skipped findings: `<list or "none">`. Contest a skipped finding when its reason is wrong about the code or the spec, or does not cover every part of the finding. Report each contest under a final `Contested skips` heading, with the finding, its reason, and the evidence that the reason is wrong or the part that it does not cover.

### 5. Dispatch the reviewers

Dispatch the reviewer of each active axis in parallel, when its condition holds:

- **Standards**: always.
- **Tests**: when the diff touches tests or changes _production logic_. Otherwise, report `no tests or logic changes`.
- **Spec**: when a spec is available.

Give each reviewer its own fresh subagent whose only context is its prompt, so that the reviews stay independent and each judges only the diff and the sources that its prompt names. If you cannot dispatch an independent subagent, stop and report the block to the user rather than reviewing inline.

The reviewer files are `standards-review.md`, `tests-review.md`, and `spec-review.md` in this skill's directory. Use this prompt for each reviewer:

> You are the `<axis>` reviewer. Carry out this review directly. Read `<absolute path of the reviewer file>` and follow it. Access: `<how to read the diff, the commits or "no commits in scope", and the reviewed files>`. Sources: `<sources>`. `<carry-over rule from step 4>`

For the Standards and Tests reviewers, the sources are the paths and scopes from step 3, or `none found`. For the Spec reviewer, the sources are the spec path or contents and its scope.

### 6. Aggregate

Under a heading for each active axis (`## Standards`, `## Tests`, `## Spec`), give the report of its reviewer, verbatim or lightly cleaned, or the skip note of that axis. Keep the findings of each axis separate and in their original order. Keep each `Contested skips` section.

End with one line for each axis that gives its finding count and its worst issue.
