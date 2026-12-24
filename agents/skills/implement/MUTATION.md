# Mutation

A _mutant_ is one small bug that you add to the production code to test the tests. The rules apply to both uses: [find gaps](#find-gaps) and [prove a deletion](#prove-a-deletion).

## Rules

- **Realistic:** a developer could make this mistake in a later edit.
- **Observable:** a user sees a wrong result, or production code acts on one. Name the input, the wrong result, and the screen or the production caller that it reaches before you run the mutant.
- **Killed:** a test _kills_ a mutant when the mutant makes it fail, through an assertion, a runtime error or a timeout. Run a failed test again, with the mutant and without it, when the mutant may not be the cause. Replace a mutant that does not compile or load.
- **Survives:** a mutant _survives_ when the full suite stays green.
- **Reverted:** undo only the edit of the mutant, so that other uncommitted work stays.

Split a slow suite into parts, such as shards, and run the parts at the same time when the free memory allows it.

## Find gaps

Find behavior that the production code can lose while every test stays green. Your prompt gives the scope. For a commit range, the scope is the production behavior that the diff changes, and not the rest of each file.

### 1. Prepare

Read the production code in scope and the tests that reach it. Read the testing rules of the repository, such as a testing section in `AGENTS.md` or a guide that it names, to learn how to run the suites and which test owns a behavior. Check that the tracked files have no uncommitted changes and that the related tests pass. If either check fails, stop and report it.

### 2. Choose the mutants

List each behavior in scope: every condition, boundary, branch, calculation and error path. For each one, find the test that would turn red if it broke, and note the behaviors that have no clear test.

Choose up to 8 mutants from the behaviors that have no clear test, and start with the worst wrong results. _Defer_ the behaviors that are left.

This step is done when each behavior on the list has a mutant, has a test that you name, or is deferred.

### 3. Run the mutants

1. Apply one mutant, run the related tests, and revert it. Repeat for each mutant.
2. Combine the mutants that are still alive and independent: they change different lines, and none can hide the effect of another. Run the full suite once with all of them. If it stays green, they all survive. If it turns red, revert them and run the full suite for each one alone.
3. Run the full suite alone for each mutant that you could not combine.

This step is done when each mutant is killed or survives, and `git status` is the same as before step 1.

### 4. Report

Give one table row for each mutant: its file and line, the change, and the test that killed it or `survived`. Then give these details for each survivor:

- the diff;
- the input, the correct result, and the wrong result;
- the test to extend, or the seam for a new test, and the case to add.

List the deferred behaviors last. Leave the tests as they are: the agent that dispatched you writes them.

## Prove a deletion

Finish one deletion before you start the next, so that each proof counts only the tests that stay.

1. For each behavior that would lose its assertion, make one mutant that the assertion kills. When no realistic and observable mutant exists, the deletion is proven.
2. Delete the test or the assertion. Run the other tests with each mutant, one at a time, and revert it. Before you call a mutant a survivor, run the full suite.
3. Keep the deletion when every mutant is killed. Otherwise, restore the test or the assertion: the deletion is _unproven_.
