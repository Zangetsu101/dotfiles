# opencrvs-core: local setup

This file isn't tracked by the repo. `worktree-overlay` links it into every worktree from `~/.dotfiles/opencrvs-core/overlay/`. Edit the file there.

`/home/tameem/projects/opencrvs-core/.scratch/` holds local notes, specs and temporary scripts. All worktrees share this folder.

## Lines and stack branches

Work goes into four lines. Each line has a home worktree in `/home/tameem/projects/opencrvs-core/`. The home worktree stays on the line's stack branch, which is the upstream branch plus a stack of commits for local environments.

| Line | Home worktree | Stack branch | Upstream |
|---|---|---|---|
| develop | `local-develop` | `origin/mul-local-env` | `origin/develop` |
| 2.1 | `v2.1` | `mul-local-env-2.1` | `origin/release/2.1.x` |
| 2.0 | `v2.0` | `mul-local-env-2.0` | `origin/release/2.0.x` |
| 1.9 | `v1.9` | `mul-local-env-1.9` | `origin/release/1.9.x` |

- Work for `develop` starts in a new worktree that T3 makes from `origin/mul-local-env`. Work for a release line starts on a new branch in the home worktree of that line.
- Make a fix in the oldest line that has the bug. Read `/home/tameem/projects/opencrvs-core/local-develop/FORWARD-MERGE.md` before you start.
- `/home/tameem/projects/opencrvs-core/develop` holds the `.git` folder. It is not a place for work.
- Locally, `origin/HEAD` points at `origin/mul-local-env`. Name `origin/develop` in full wherever you mean `develop`. T3 runs `git remote set-head --auto origin` and tries to set `origin/HEAD` back to `develop`. The `reference-transaction` hook from `worktree-overlay` rejects that change. The hook needs git 2.46 or newer.

The T3 scheduled task "Sync local environment branches with origin" rebases each stack branch onto its upstream. It also pushes `mul-local-env` to origin. The release stack branches stay local. Leave all rebases and pushes of stack branches to the task. If a stack branch is behind its upstream, tell the user.

### Before you open a PR

Open the PR from a separate branch that holds only your commits on top of the upstream, with the upstream as the PR base. The work branch keeps the stack, so the environment keeps working. The task rewrites the stack branches often, so find the first commit of your work with `--fork-point <stack branch>`. A plain merge base can include commits from the stack. A checkout of the PR branch has no stack files, so stop any environment that runs in that worktree first.

## Local environments

A stack branch runs many environments as host node processes over one shared dependency singleton. All four lines share one registry and one singleton. The design is in `/home/tameem/projects/opencrvs-core/local-develop/docs/adr/0005-multiple-local-environments.md`. Use the words in the "Local environments" section of `/home/tameem/projects/opencrvs-core/local-develop/CONTEXT.md`.

Use the package manager whose lockfile is in the worktree. Start an environment in this order:

1. `dev --only-dependencies` starts the singleton, waits for it and exits. It is safe to run again.
2. `dev --only-services` starts this environment. The environment is up when `curl -sf localhost:<gateway port>/ping` succeeds.
3. Only in 2.0 and 1.9: run `yarn dev` in `~/projects/opencrvs-farajaland/v2.0` or `v1.9`. These lines use the countryconfig from that repo.
4. `seed:dev` seeds the environment.

Slots follow registration order, so read the ports of an environment with `env:lookup`.

### Shared state

- The environment name comes from the worktree directory name. A renamed or moved worktree gets a new, empty environment. Pass `--env <old name>` to keep using the old one.
- `deps:down -v` wipes the data of every environment, not only the data of the calling one.
- Before you remove a worktree, run `env:destroy <name>` in the line that made the environment. Only that line knows all of the databases of the environment.
- A dependency that more than one line defines must have the same definition in each line. A different definition makes the singleton recreate the container under the other lines. If you change one, change it in every line.

## Worktree setup

- In a pnpm worktree, the `post-checkout` hook runs `pnpm install` in the background. If `node_modules` is missing or a command cannot find a package, read `$(git rev-parse --absolute-git-dir)/pnpm-install.log`. Wait until its last line is `pnpm install: done`. If the last line says `failed`, run `pnpm install` yourself.
- Every worktree shares one nx cache through a `.nx/cache` symlink. `nx reset` removes the symlink. After `nx reset`, run `~/.dotfiles/opencrvs-core/bin/worktree-overlay` again.
