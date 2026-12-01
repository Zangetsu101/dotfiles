#!/usr/bin/env bash
# PreToolUse(Bash): block `npx <package>` and say what to run instead. In a
# worktree without node_modules, npx downloads whatever version is latest.
input=$(cat)
cmd=$(jq -r '.tool_input.command // ""' <<<"$input")

# npx where a command starts: at line start or after ; & | ( or $(, then any
# VAR=value words, then any runner such as `timeout 900` or `xargs -0`. So a
# quoted mention in a message or a grep pattern is left alone.
assign='[A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*'
runner="([^[:space:]]*/)?(timeout|time|env|nice|nohup|xargs)([[:space:]]+(-[^[:space:]]*|\"[^\"]*\"|[0-9][^[:space:]]*|$assign))*"
npx="(^|[;&|(])[[:space:]]*($assign[[:space:]]+)*($runner[[:space:]]+)*npx([[:space:]]+-[^[:space:]]+)*[[:space:]]+[^-[:space:]][^[:space:]]*"
pkg=$(grep -oE "$npx" <<<"$cmd" | head -1 | awk '{print $NF}')
[ -z "$pkg" ] && exit 0
# Remove the quotes and the characters that close the command, then the
# version: "prettier@3" and @playwright/test@1.48.0 become prettier and
# @playwright/test.
pkg=$(sed -E 's/^["'\'']+//; s/[");&|'\''].*$//; s/^(@?[^@]+)@.*$/\1/' <<<"$pkg")

dir=${CLAUDE_PROJECT_DIR:-$(jq -r '.cwd // "."' <<<"$input")}
if [ -f "$dir/yarn.lock" ] && [ ! -f "$dir/pnpm-lock.yaml" ]; then
  run="yarn $pkg" install="yarn install"
else
  run="pnpm exec $pkg" install="pnpm install"
fi

case $pkg in
pnpm) why="Run \`pnpm\` instead of \`npx pnpm@<version>\`: corepack runs the pnpm version that the packageManager field in package.json names." ;;
knip) why="knip is not a dependency: use \`pnpm knip:compare\`." ;;
*) why="Use \`$run\` instead of \`npx $pkg\`: npx downloads the latest version when the worktree has no node_modules. If \`$run\` cannot find it, run \`$install\` first." ;;
esac

jq -n --arg why "$why" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $why}}'
