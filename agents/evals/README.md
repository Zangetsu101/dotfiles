# Evals

The evals check the reviewers of the `code-review` skill. Each case runs a reviewer with `claude -p` on a real repository at pinned commits. Then a judge model grades the report against the pass condition of the case.

```sh
node --experimental-strip-types agents/evals/run.ts --models opus,sonnet
```

One run has 5 trials of each case on each model. It takes about 7 minutes and costs about $10.80. A run with `--concurrency 10` takes about 3 minutes. The other options are in the usage comment at the top of `run.ts`. The run uses the rules in the checkout that holds `run.ts`, so a run from a worktree tests the rules of that worktree.

## Change a rule

1. Find or add a case that shows the problem. Run the evals on the current rules, and check that the case fails.
2. Change the rules in a worktree, and commit the change.
3. Run the evals from the worktree.
4. Commit the result file with a message that gives the pass rate of each case on each model.

The change is done when each case passes at least 4 of 5 trials on each model, the run has no infra trials, and the committed result has `dirty: false`.

## Add a case

1. Pick a real change in which a reviewer made the mistake. The reviewer reads the full repository and not only the diff, so use the real repository and not a smaller fixture.
2. Pin `base` and `head` to commits on the default branch, so that the commits stay available.
3. Write the pass condition. List the requests that fail the case and the requests that it allows. When the case is about coverage that already exists, list the transitions that the existing tests check, so that the judge grades each trial in the same way.
4. Check that the suite has a control for the case. A case that stops a request needs a control in which the reviewer must make that request. Without the control, a rule change can pass by making the reviewer report nothing.

The case is done when it fails on the current rules and its control passes.

These fields of `suite.json` need more than their names:

- `dropPaths`: paths that the fixture removes from the change. The fixture is then one commit on `base`, so `git log` does not show the removed files. Use it to remove the tests from a real fix.
- `patch`: a patch file, relative to the directory of the suite, that the fixture applies on top of `head`. The fixture is then one commit on `base`. Use it to restore a mistake that was corrected before the commit.
- `sources`: the standards that the reviewer gets. `root` is `agents` for a file in this directory, or `caseRepo` for a file in the repository of the case.

## Read a result

Each run writes a file to `results/`:

- `dotfilesSha`: the commit that the run used.
- `dirty`: `true` when the dotfiles repository had uncommitted changes. The reviewer also loads `claude/CLAUDE.md`, so the check covers the whole repository.
- `ruleHashes`: the hash of each rule file when the run started.
- `trials`: the prompt, the report and the verdict of each trial.

An `infra` trial is a fault in the run, such as a failed `claude` call or a broken fixture. The pass rate leaves it out, and the cause is in its `error` field.
