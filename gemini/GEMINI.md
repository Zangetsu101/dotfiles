@[GitHub](~/.agents/rules/github.md)

When the user invokes `$<name>` and `<name>` is not in `<skills>`, before any other action, read and follow `.agents/skills/<name>/SKILL.md` in the project, or `~/.agents/skills/<name>/SKILL.md` if that file does not exist. If neither file exists, tell the user and stop.
