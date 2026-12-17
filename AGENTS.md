- If changes could disrupt running Pi sessions, implement them in a dedicated Git worktree in the current agent by default, leaving the checkout used by those sessions unchanged until deployment.
- follow conventional commit messages.
- Evals: a change to `agents/skills/code-review/` or `agents/TESTING_STANDARDS.md` must pass the evals in `agents/evals/`. Follow `agents/evals/README.md`.

## Agent skills

### Domain docs

This repository uses a single-context layout. See `docs/agents/domain.md`.
