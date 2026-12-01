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
# denies_in <project dir> <command> <text> [<absent text>]: the hook denies the
# command, the reason has the text, and the reason does not have the absent text.
denies_in() {
  local r; r=$(reason "$1" "$2")
  if [ -n "$r" ] && [[ $r == *"$3"* ]] && { [ -z "${4-}" ] || [[ $r != *"$4"* ]]; }; then
    ok "denies in $(basename "$1"): $2"
  else
    fail "denies in $(basename "$1"): $2 (reason: ${r:-none})"
  fi
}
denies() { denies_in "$T/pnpm" "$@"; }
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
denies 'npx @opencrvs/toolkit build' 'binary that @opencrvs/toolkit installs'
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
denies 'timeout -s KILL 900 npx nx run x' 'pnpm exec nx'
denies 'xargs -I {} npx prettier --check {}' 'pnpm exec prettier'
denies 'env -u FOO npx tsc' 'pnpm exec tsc'
denies '{ npx tsc; }' 'pnpm exec tsc'
denies 'if npx tsc; then echo ok; fi' 'pnpm exec tsc'
denies 'for f in a; do npx prettier $f; done' 'pnpm exec prettier'
denies 'echo "$(npx tsc --version)"' 'pnpm exec tsc'
denies 'bash -c "cd pkg && npx tsc"' 'pnpm exec tsc'
denies "sh -c 'npx prettier --check .'" 'pnpm exec prettier'
denies "xargs -I {} sh -c 'npx prettier {}'" 'pnpm exec prettier'
denies "bash -lc 'cd x; npx tsc'" 'pnpm exec tsc'
denies "/bin/sh -c 'npx tsc'" 'pnpm exec tsc'
denies '/usr/bin/time -f "wall %e s, maxrss %M KB" npx tsc -p x' 'pnpm exec tsc'

# --- npx options and versions
denies 'npx -y prettier@3 --write x' 'pnpm exec prettier'
denies 'npx --yes prettier@3.3.3 --check .' 'pnpm exec prettier'
denies 'npx --yes prettier@$(jq -r .version package.json) x' 'pnpm exec prettier'
denies 'npx prettier@latest --check .' 'pnpm exec prettier'
denies 'npx @playwright/test@1.48.0 test' 'binary that @playwright/test installs'
denies 'npx --package=prettier prettier x' 'pnpm exec prettier'
denies 'npx -p @playwright/test playwright test' 'pnpm exec playwright'
denies 'npx --package @playwright/test playwright test' 'pnpm exec playwright'
denies 'npx --yes pnpm@10.34.9 install --lockfile-only' 'corepack'
denies 'npx --yes "pnpm@10.34.9" install' 'corepack'
denies 'npx --yes "${pm%%+*}" install' 'npx ${pm%%+*}'

# --- a mention of npx is not a command
allows 'echo "use npx tsc"'
allows "grep -n 'npx prettier' file"
allows 'git commit -m "fix: stop npx tsc"'
allows 'echo "a; npx tsc"'
allows "grep -c 'npx prettier' f"
allows 'grep -c "npx tsc" f'
allows $'git commit -F - <<EOF\n- Name the binary for `npx -p <package> <binary>`.\nEOF'
allows 'git commit -m "use `npx tsc` here"'
allows 'git commit -m "fix (npx tsc) now blocked"'
allows "git commit -m 'fix (npx tsc) now'"
allows $'git commit -m "fix: deny it\nnpx tsc is blocked now"'
allows 'pnpm exec tsc'
allows 'npx --version'

# --- the yarn lines run repo tools with yarn
denies_in "$T/yarn" 'npx tsc --noEmit' 'yarn tsc' 'pnpm'
denies_in "$T/yarn" 'npx --yes pnpm@10.34.9 install' 'run `yarn`' 'corepack'
denies_in "$T/yarn" 'npx knip' 'not a dependency' 'knip:compare'

[ "$fails" -eq 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
