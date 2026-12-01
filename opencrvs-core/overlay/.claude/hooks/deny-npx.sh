#!/usr/bin/env bash
# PreToolUse(Bash): block `npx <package>` and say what to run instead. In a
# worktree without node_modules, npx downloads whatever version is latest.
input=$(cat)
cmd=$(jq -r '.tool_input.command // ""' <<<"$input")

# The string in `sh -c '...'` or `bash -lc '...'` is a command: put ; in place
# of its quotes. Then replace each other quoted string that has a space with
# Q, so that a mention such as `git commit -m "fix (npx tsc)"` does not look
# like a command. A string with $( stays, because it can run npx.
cmd=$(perl -0pe 's/(\b(?:ba|z|da)?sh\s+-[a-z]*c\s+)(['\''"])(.*?)\2/$1; $3 ;/gs; s/('\''[^'\'']*'\''|"(?:[^"\\]|\\.)*")/my $q = $1; $q =~ m{\s} && $q !~ m{\$\(} ? "Q" : $q/ge' <<<"$cmd")

# npx where a command starts: at line start or after ; & | ( or {, then any
# VAR=value words, shell keywords such as `do`, and runners such as
# `timeout -s KILL 900` or `xargs -I {}`. A backtick is not a command start,
# because Markdown in a commit message or a PR body uses it for code.
assign_pattern='[A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*'
keyword_pattern='(if|then|do|else|elif|while|until|!)'
runner_pattern='([^[:space:]]*/)?(timeout|time|env|nice|nohup|xargs|sudo)([[:space:]]+[^;&|()[:space:]]+)*'
option_pattern='((-p|--package)[[:space:]]+[^[:space:]]+|-[^[:space:]]+)'
npx_pattern="(^|[;&|({])[[:space:]]*(($assign_pattern|$keyword_pattern|$runner_pattern)[[:space:]]+)*npx([[:space:]]+$option_pattern)*[[:space:]]+[^-[:space:]][^[:space:]]*"
pkg=$(grep -oE "$npx_pattern" <<<"$cmd" | head -1 | awk '{print $NF}')
[ -z "$pkg" ] && exit 0
# "prettier@3" becomes prettier, and @playwright/test@1.48.0 becomes
# @playwright/test.
pkg=$(sed -E 's/^["'\'']+//; s/[");&|`'\''].*$//; s/^(@?[^@]+)@.*$/\1/' <<<"$pkg")

dir=${CLAUDE_PROJECT_DIR:-$(jq -r '.cwd // "."' <<<"$input")}
if [ -f "$dir/yarn.lock" ] && [ ! -f "$dir/pnpm-lock.yaml" ]; then
  pm=yarn exec=yarn
else
  pm=pnpm exec="pnpm exec"
fi
download_note="npx downloads the latest version when the worktree has no node_modules. If \`$exec\` cannot find it, run \`$pm install\` first."

case $pm:$pkg in
pnpm:pnpm) reason="Run \`pnpm\` instead of \`npx pnpm@<version>\`: corepack runs the pnpm version that the packageManager field in package.json names." ;;
yarn:pnpm) reason="This line uses yarn, not pnpm: run \`yarn\`." ;;
pnpm:knip) reason="knip is not a dependency: use \`pnpm knip:compare\`." ;;
yarn:knip) reason="knip is not a dependency of this line." ;;
*:@*) reason="Use \`$exec <binary>\` instead of \`npx $pkg\`, with the binary that $pkg installs. $download_note" ;;
*) reason="Use \`$exec $pkg\` instead of \`npx $pkg\`: $download_note" ;;
esac

jq -n --arg reason "$reason" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $reason}}'
