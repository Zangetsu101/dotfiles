# Mutation

Find behavior that the production code can lose while every test stays _green_. Your prompt gives the scope: a commit range or a list of files. A _mutant_ is one small bug that you add to the code in scope. A test _kills_ a mutant when it turns _red_. A mutant _survives_ when the full suite stays green.

## 1. Prepare

Read the production code in scope and the tests that reach it. Read the testing rules of the repository, such as a testing section in `AGENTS.md` or a guide that it names, to learn how to run the suites and which test owns a behavior. Check that `git status` is clean and that the related tests pass. If either check fails, stop and report it.

## 2. Choose the mutants

List each behavior in scope: every condition, boundary, branch, calculation and error path. For each one, find the test that would turn red if it broke, and note the behaviors that have no clear test.

Choose up to 8 mutants, and start with the behaviors that have no clear test. Each mutant must meet both conditions:

- **Realistic:** a developer could make this mistake in a later edit.
- **Observable:** a user sees a wrong result, or production code acts on one. Name the input, the wrong result, and the screen or the production caller that it reaches before you run the mutant.

This step is done when each behavior on the list has a mutant, or a test that you name.

## 3. Run the mutants

Split a slow suite into parts, such as shards, and run the parts at the same time when the free memory allows it.

1. Apply one mutant, run the related tests, and revert it. Repeat for each mutant.
2. Apply all the mutants that the related tests did not kill, and run the full suite once. If it stays green, they all survive. If it turns red, run the full suite for each of them alone.
3. Revert every mutant.

A failure counts as a kill only when an assertion fails because of the mutant. Run a test again when it fails for another reason, such as a timeout or a syntax error.

This step is done when each mutant is killed or survives, and `git status` is clean.

## 4. Report

Give one table row for each mutant: its file and line, the change, and the test that killed it or `survived`. Then give these details for each survivor:

- the diff;
- the input, the correct result, and the wrong result;
- the owner test to extend, and the case to add.

List last the behaviors that you found no test for and did not mutate. Leave the tests as they are: the agent that dispatched you writes them.
