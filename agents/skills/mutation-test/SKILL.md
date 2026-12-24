---
name: mutation-test
description: "Use when the user asks for mutation testing of changes or files."
---

Add small bugs to the production code to test its tests. To prove that a test or an assertion is redundant, follow "Prove a deletion" in [MUTATION.md](MUTATION.md). For all other requests, follow these steps to find gaps.

## 1. Set the scope

Use the commit range or the files that the caller names. When the caller names neither, use the commits of the current branch since its merge base with the default branch. Ask the user for the scope when that range is empty.

The tester needs a checkout without uncommitted changes to tracked files. If there are such changes, ask the user to commit or stash them.

## 2. Dispatch the tester

Dispatch a fresh subagent, and leave the checkout as it is until the subagent reports. Use this prompt:

> You are the mutation tester. Carry out this work directly. Read `<absolute path of MUTATION.md in this skill's directory>`, and follow its rules and "Find gaps". Scope: `<commit range or files>` in `<checkout>`.

If the dispatch fails, or the tester stops before it completes "Find gaps", undo the edits that the tester left, fix the cause, and dispatch once more. If that also fails, report the block and stop.

## 3. Report

Give the report of the tester, verbatim or lightly cleaned: the table of mutants, the details of each survivor, and the deferred behaviors. Leave the tests as they are: the caller decides which survivors get a test.

This step is done when the report accounts for each mutant and each deferred behavior, and no mutant is left in the code.
