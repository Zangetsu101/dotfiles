---
name: mutation-test
description: "Use when the user asks for mutation testing of changes or files."
---

A _mutant_ is one small bug added to production code to test its tests. Follow [Rules](#rules) for both modes: [Find gaps](#find-gaps) (default) or [Prove a deletion](#prove-a-deletion).

## Rules

- **Realistic:** a developer could make this mistake in a later edit.
- **Observable:** a user sees a wrong result, or production code acts on one. Name the input, the wrong result, and the screen or production caller that it reaches before running the mutant.
- **Killed:** a test _kills_ a mutant when the mutant makes it fail, through an assertion, a runtime error, or a timeout. Run a failed test again, with the mutant and without it, when the mutant may not be the cause. Replace a mutant that does not compile or load.
- **Survives:** a mutant _survives_ when the full suite stays green.
- **Reverted:** undo each mutant edit after running its check.

## Find gaps

Find production behavior that can break while every test stays green.

### 1. Set the scope

Use the commit range or files that the caller names. When the caller names neither, use the commits of the current branch since its merge base with the default branch. Ask the user for the scope when that range is empty.

The tester needs a checkout without uncommitted changes to tracked files. If there are such changes, report the block, or ask the user to commit or stash them when invoked directly.

### 2. Dispatch the tester

Dispatch a fresh subagent, and leave the checkout as it is until it reports. Use this prompt:

> You are the mutation tester. Carry out this work directly. Read `<absolute path of SKILL.md in this skill's directory>`, and follow only "Rules" and "Tester procedure". Scope: `<commit range or files>` in `<checkout>`.

If the dispatch fails, or the tester stops before completing the procedure, undo any edits it left, fix the cause, and dispatch once more. If that also fails, report the block and stop.

### 3. Report

Give the tester's report, verbatim or lightly cleaned: the table of mutants, the details of each survivor, and the deferred behaviors. Leave the tests as they are: the caller decides which survivors get a test.

This step is done when the report accounts for each mutant and each deferred behavior, and no mutant is left in the code.

## Tester procedure

Only the dispatched tester follows this section. Your prompt gives the scope. For a commit range, the scope is the production behavior that the diff changes, and not the rest of each file.

### 1. Prepare

Read the production code in scope and the tests that reach it. Read `~/.agents/TESTING_STANDARDS.md` (when it exists) and the repository's testing rules, such as a testing section in `AGENTS.md` or a guide that it names, to learn how to run the suites and which test owns a behavior. Check that tracked files have no uncommitted changes and that the related tests pass. If either check fails, stop and report it.

### 2. Choose the mutants

List each behavior in scope: every condition, boundary, branch, calculation, and error path. For each one, find the test that would turn red if it broke, and note the behaviors that have no clear test.

Choose up to 8 mutants from the behaviors that have no clear test, starting with the worst wrong results. _Defer_ the behaviors that are left.

This step is done when each behavior on the list has a mutant, has a test that you name, or is deferred.

### 3. Run the mutants

Split a slow suite into parts, such as shards, and run the parts in parallel when free memory allows it.

1. Apply one mutant, run the related tests, and revert it. Repeat for each mutant.
2. Combine the mutants that are still alive and independent: they change different lines, and none can hide the effect of another. Run the full suite once with all of them. If it stays green, they all survive. If it turns red, revert them and run the full suite for each one alone.
3. Run the full suite alone for each mutant that you could not combine.

This step is done when each mutant is killed or survives, and `git status` is the same as before step 1.

### 4. Report

Give one table row for each mutant: its file and line, the change, and the test that killed it or `survived`. Then give these details for each survivor:

- the diff;
- the input, the correct result, and the wrong result;
- the test to extend, or the existing seam for a new test, and the case to add.

List the deferred behaviors last. Leave the tests as they are: the agent that dispatched you writes them.

## Prove a deletion

Prove that a test or an assertion is redundant before keeping its deletion. Finish one deletion before starting the next, so each proof counts only the tests that stay. Undo only the edit of each mutant, so other uncommitted work stays.

1. For each behavior that would lose its assertion, make one mutant that the assertion kills. A behavior with no realistic and observable mutant needs no proof.
2. Delete the test or assertion. Run the other tests with each mutant, one at a time, and revert it.
3. Keep the deletion when every mutant is killed. Otherwise, restore the test or assertion: the deletion is _unproven_.

This step is done when every mutant is reverted, and each deletion is either kept or restored as _unproven_ with its surviving mutant named.
