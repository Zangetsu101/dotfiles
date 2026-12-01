#!/usr/bin/env bash
# Tests overlay/.claude/hooks/deny-npx.sh with commands from real agent threads.
#   opencrvs-core/test/deny-npx.test.sh
set -uo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
HOOK="$HERE/../overlay/.claude/hooks/deny-npx.sh"
fails=0

ok()   { echo "ok   $1"; }
fail() { echo "FAIL $1"; fails=$((fails + 1)); }

T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
mkdir -p "$T/pnpm" "$T/yarn"
touch "$T/pnpm/pnpm-lock.yaml" "$T/yarn/yarn.lock"

# reason <project dir> <command>: the deny reason, or empty when the hook allows.
reason() {
  jq -n --arg c "$2" --arg d "$1" '{cwd: $d, tool_input: {command: $c}}' |
    CLAUDE_PROJECT_DIR=$1 "$HOOK" | jq -r '.hookSpecificOutput.permissionDecisionReason // empty'
}
# denies <command> <text>: the hook denies the command, and the reason has the text.
denies() {
  local r; r=$(reason "$T/pnpm" "$1")
  if [ -n "$r" ] && [[ $r == *"$2"* ]]; then ok "denies: $1"; else fail "denies: $1 (reason: ${r:-none})"; fi
}
allows() {
  local r; r=$(reason "$T/pnpm" "$1")
  if [ -z "$r" ]; then ok "allows: $1"; else fail "allows: $1 (reason: $r)"; fi
}

# --- every package that npx runs, not only a list of tools
denies 'npx tsc --noEmit' 'pnpm exec tsc'
denies 'npx nx run @opencrvs/client:lint' 'pnpm exec nx'
denies 'npx jest src/a.test.ts' 'pnpm exec jest'
denies 'npx playwright test' 'pnpm exec playwright'
denies 'npx tsx scripts/x.ts' 'pnpm exec tsx'
denies 'npx esbuild a.ts' 'pnpm exec esbuild'
denies 'npx @opencrvs/toolkit build' 'pnpm exec @opencrvs/toolkit'
denies 'npx knip' 'pnpm knip:compare'

# --- npx where a command starts
denies 'cd pkg && npx tsc' 'pnpm exec tsc'
denies 'a; npx tsc' 'pnpm exec tsc'
denies 'x || npx tsc' 'pnpm exec tsc'
denies '(npx tsc)' 'pnpm exec tsc'
denies 'echo $(npx tsc)' 'pnpm exec tsc'
denies 'CI=1 FOO=bar npx vitest' 'pnpm exec vitest'
denies 'timeout 900 npx nx run @opencrvs/testland:test' 'pnpm exec nx'
denies 'time npx vitest run' 'pnpm exec vitest'
denies 'env CI=1 npx vitest' 'pnpm exec vitest'
denies 'nice -n 10 npx tsc' 'pnpm exec tsc'
denies 'nohup npx tsc' 'pnpm exec tsc'
denies 'git diff --name-only | xargs npx prettier --check' 'pnpm exec prettier'
denies 'xargs -0 npx prettier --write' 'pnpm exec prettier'
denies '/usr/bin/time -f "wall %e s, maxrss %M KB" npx tsc -p x' 'pnpm exec tsc'

# --- npx options and versions
denies 'npx -y prettier@3 --write x' 'pnpm exec prettier'
denies 'npx --yes prettier@3.3.3 --check .' 'pnpm exec prettier'
denies 'npx --yes prettier@$(jq -r .version package.json) x' 'pnpm exec prettier'
denies 'npx prettier@latest --check .' 'pnpm exec prettier'
denies 'npx @playwright/test@1.48.0 test' 'pnpm exec @playwright/test'
denies 'npx --package=prettier prettier x' 'pnpm exec prettier'
denies 'npx --yes pnpm@10.34.9 install --lockfile-only' 'corepack'
denies 'npx --yes "pnpm@10.34.9" install' 'corepack'
denies 'npx --yes "${pm%%+*}" install' 'npx ${pm%%+*}'

# --- a mention of npx is not a command
allows 'echo "use npx tsc"'
allows "grep -n 'npx prettier' file"
allows 'git commit -m "fix: stop npx tsc"'
allows 'pnpm exec tsc'
allows 'npx --version'

# --- the yarn lines run repo tools with yarn
r=$(reason "$T/yarn" 'npx tsc --noEmit')
if [[ $r == *'yarn tsc'* && $r != *'pnpm'* ]]; then ok "yarn line: says yarn"; else fail "yarn line: says yarn (reason: ${r:-none})"; fi

[ "$fails" -eq 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
