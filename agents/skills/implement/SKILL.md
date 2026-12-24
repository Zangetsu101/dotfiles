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

## 4. Clean and commit

Use /deslop to clean the diff, and rerun the affected checks after its edits. Collect the after evidence. Commit the cleaned work to the current branch.

## 5. Mutate

Do this step when the committed work changes production logic. Dispatch a fresh subagent that did not write the code, and leave the checkout as it is until the subagent reports. Use this prompt:

> You are the mutation tester. Carry out this work directly. Read `<absolute path of MUTATION.md in this skill's directory>`, and follow its rules and "Find gaps". Scope: the commits `<commit before your work>..HEAD` in `<checkout>`.

If the report does not give a result for each mutant, restore the checkout, fix the cause, and dispatch once more. If that also fails, record the block for the report and continue with step 6.

Add a test case for each survivor and each deferred behavior in the report. Extend the test that the report names, or add one at the named seam. Check that the case is red with a mutant of that behavior and green without it. Leave out a case only when its wrong result is too minor to justify a test, and record the reason. Rerun the affected checks and commit the tests.

This step is done when each survivor and each deferred behavior has a test or a recorded reason, or when the block is recorded. No mutant is left in the code.

## 6. Review

Review the committed work in rounds. Each axis of /code-review runs its own rounds, and every axis starts open. Every round uses the same fixed point, which is the commit before your work. In each round:

1. Use /code-review on the committed work, and name the open axes. Pass the spec source (a spec, tickets, or the user's request) and the part of it that this work implements. From round 2, pass each finding that you skipped on an open axis as a skipped finding, with its axis and reason. Pass the findings that wait for the user as settled findings.
2. For each finding that deletes a test or an assertion as redundant, follow "Prove a deletion" in [MUTATION.md](MUTATION.md). When the finding contests an earlier skip, choose mutants that answer its objection.
3. Fix every other finding, and treat each judgement call as a finding to fix. Skip a finding only when its fix is large, speculative, in conflict with the spec, or an unproven deletion. The reason for an unproven deletion is its surviving mutant.
4. Treat a contested skip as a finding to fix. If you still skip it, record the objection for the report. The finding then waits for the user.
5. Rerun the affected checks and commit the fixes.
6. Close each axis that gave no finding to fix in this round, and each axis that completed its third round.

Stop when all axes are closed.

This step is done when each finding from every round is fixed or is recorded for the report with a one-line reason for the skip.

## 7. Report

In your final reply, give:

- the before and after evidence;
- each survivor or deferred behavior without a test, with its reason, or the block that stopped step 5;
- each skipped finding with its reason, and the objection for each contested skip.
