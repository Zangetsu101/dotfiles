---
name: implement
source: https://github.com/mattpocock/skills/tree/main/skills/engineering/implement
description: "Use before you edit code for any change, even a small one: a feature, a fix, or a refactor. Covers changes from a chat request, a spec, or tickets."
---

Implement the work the user described. Follow these steps in order.

## 1. Collect the before evidence

Collect the before half of the [evidence](EVIDENCE.md) before you edit any code.

## 2. Choose the path

A change is small when it meets all of these conditions:

- It changes logic in at most one place, or it is a mechanical change such as a rename or a move.
- It keeps stored data, schemas, public interfaces, and dependencies as they are.
- Existing tests cover the behavior that it changes.

For a small change, make the change, collect the after evidence, tell the user that you used the short path of this skill, and stop. For all other changes, continue with step 3.

## 3. Build

Use /tdd where possible, at pre-agreed seams. Run typechecking and single test files regularly.

This step is done when the full test suite passes.

## 4. Check mutation coverage

Do this step when you changed logic or its behavioral tests. Look for an existing mutation-testing command, and run it against the changed logic. For each surviving mutation that shows missing behavioral coverage, add a test.

This step is done when you have the scope, the results, and the unresolved gaps for the report. If a focused run is unavailable or impractical, record why you skipped it.

## 5. Clean and commit

Use /deslop to clean the diff, and rerun the affected checks after its edits. Collect the after evidence. Commit the cleaned work to the current branch.

## 6. Review

Review the committed work in rounds. Each axis of /code-review runs its own rounds, and every axis starts open. Every round uses the same fixed point, which is the commit before your work. In each round:

1. Use /code-review on the committed work, and name the open axes. From round 2, pass each finding that you skipped on an open axis as a skipped finding, with its axis and reason. Pass the findings that wait for the user as settled findings.
2. Fix every finding, and treat each judgement call as a finding to fix. Skip a finding only when its fix is large, speculative, or in conflict with the spec.
3. Treat a contested skip as a finding to fix. If you still skip it, record the objection for the report. The finding then waits for the user.
4. Rerun the affected checks and commit the fixes.
5. Close each axis that gave no finding to fix in this round, and each axis that completed its third round.

Stop when all axes are closed.

This step is done when each finding from every round is fixed or is recorded for the report with a one-line reason for the skip.

## 7. Report

In your final reply, give:

- the before and after evidence;
- the mutation-testing scope, results, and unresolved gaps, or why you skipped it;
- each skipped finding with its reason, and the objection for each contested skip.
