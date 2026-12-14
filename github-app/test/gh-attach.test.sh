#!/usr/bin/env bash
# Tests the --attach path of the gh wrapper and gh-attach-token-store.
# Stub gh, secret-tool and gh-app-token commands replace GitHub and the keyring.
#   github-app/test/gh-attach.test.sh
set -uo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=../bin/common.sh
REAL_GH_FOR_CONTRACT=$(source "$HERE/../bin/common.sh"; find_real_gh "$(readlink -f "$HERE/../bin/gh")")
fails=0

ok()   { echo "ok   $1"; }
fail() { echo "FAIL $1"; fails=$((fails + 1)); }
# check <name> <actual> <expected>
check() {
  if [[ "$2" == "$3" ]]; then ok "$1"; else fail "$1"$'\n'"  expected: $3"$'\n'"  actual:   $2"; fi
}

T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/stubs" "$T/config/github-app" "$T/work"
cp "$HERE/../bin/gh" "$HERE/../bin/common.sh" "$HERE/../bin/gh-attach-token-store" "$T/bin/"

# The bot token helper. The real helper calls GitHub.
cat > "$T/bin/gh-app-token" <<'EOF'
#!/usr/bin/env bash
echo bot-token
EOF

# The real gh. GET /user answers 200 only for $STUB_VALID_TOKEN, unless
# $STUB_API_STATUS sets the status. "none" means a network error, with no response.
# Other commands write one line to the log.
cat > "$T/stubs/gh" <<'EOF'
#!/usr/bin/env bash
if [[ "$*" == "api -i user"* ]]; then
  status="${STUB_API_STATUS:-}"
  if [[ -z "$status" ]]; then
    if [[ -n "${STUB_VALID_TOKEN:-}" && "${GH_TOKEN:-}" == "$STUB_VALID_TOKEN" ]]; then
      status='200 OK'
    else
      status='401 Unauthorized'
    fi
  fi
  [[ "$status" == none ]] && exit 1
  printf 'HTTP/2.0 %s\n' "$status"
  if [[ -n "${STUB_EXPIRY:-}" ]]; then
    printf '%s: %s\r\n' "${STUB_EXPIRY_HEADER:-github-authentication-token-expiration}" "$STUB_EXPIRY"
  fi
  printf '\r\n'
  [[ "$status" == 200* ]] || exit 1
  echo octo
  exit 0
fi
echo "GH_TOKEN=${GH_TOKEN:-} GITHUB_TOKEN=${GITHUB_TOKEN:-} args=$*" >> "$STUB_DIR/gh.log"
exit "${STUB_GH_EXIT:-0}"
EOF

# The keyring. It keeps each entry in a file whose name is the attributes.
cat > "$T/stubs/secret-tool" <<'EOF'
#!/usr/bin/env bash
cmd="$1"; shift
[[ "$cmd" == store ]] && shift
entry="$STUB_DIR/keyring/$(IFS=_; echo "$*")"
case "$cmd" in
  lookup)
    [[ -n "${STUB_LOOKUP_EMPTY:-}" ]] && exit 0
    [[ -f "$entry" ]] && cat "$entry" ;;
  store)
    [[ -n "${STUB_STORE_FAIL:-}" ]] && exit 1
    cat > "$entry" ;;
esac
EOF
chmod +x "$T/bin/"* "$T/stubs/"*

# $T/bin comes first, so that the scripts must skip the wrapper to find the real gh.
export STUB_DIR="$T" PATH="$T/bin:$T/stubs:$PATH" XDG_CONFIG_HOME="$T/config"
ENTRY="$T/keyring/service_github-app_account_user-attach-token"
cd "$T/work" || exit 1

reset() {
  rm -rf "$T/gh.log" "$T/keyring"; mkdir -p "$T/keyring"
  unset STUB_GH_EXIT STUB_API_STATUS STUB_VALID_TOKEN STUB_EXPIRY STUB_EXPIRY_HEADER \
    STUB_LOOKUP_EMPTY STUB_STORE_FAIL GH_TOKEN GITHUB_TOKEN
  export T3CODE_THREAD_ID=thread
}
log() { cat "$T/gh.log" 2>/dev/null; }
# with_user_token <gh args...>: run the wrapper with "user-token" in the keyring, and print the log.
with_user_token() { reset; printf 'user-token' > "$ENTRY"; gh "$@"; log; }
store() { gh-attach-token-store 2>&1; }

no_token="gh wrapper: --attach needs the user's token, but the keyring has none.
gh wrapper: store one with gh-attach-token-store."
expired="gh wrapper: GitHub did not accept the user's token for --attach. It has expired, or someone revoked it.
gh wrapper: store a new one with gh-attach-token-store."

# --- which commands use the user's token
check "user token: --attach" "$(with_user_token pr comment 1 --attach f.png)" \
  "GH_TOKEN=user-token GITHUB_TOKEN= args=pr comment 1 --attach f.png"
check "user token: --attach=" "$(with_user_token issue edit 1 --attach=f.png)" \
  "GH_TOKEN=user-token GITHUB_TOKEN= args=issue edit 1 --attach=f.png"
check "user token: any command" "$(with_user_token api x --attach f.png)" \
  "GH_TOKEN=user-token GITHUB_TOKEN= args=api x --attach f.png"
# A flag value that is exactly --attach also matches. The wrapper does not parse flag values.
check "user token: --attach as a flag value" "$(with_user_token pr comment 1 --body --attach)" \
  "GH_TOKEN=user-token GITHUB_TOKEN= args=pr comment 1 --body --attach"
check "bot token: --attach after --" "$(with_user_token pr comment 1 -- --attach)" \
  "GH_TOKEN=bot-token GITHUB_TOKEN= args=pr comment 1 -- --attach"
check "bot token: no --attach" "$(with_user_token repo view)" \
  "GH_TOKEN=bot-token GITHUB_TOKEN= args=repo view"
check "bot token: no arguments" "$(with_user_token)" \
  "GH_TOKEN=bot-token GITHUB_TOKEN= args="

# --- the user's token replaces a token in the environment
check "replaces GH_TOKEN and GITHUB_TOKEN" \
  "$(GH_TOKEN=bot GITHUB_TOKEN=bot with_user_token pr comment 1 --attach f.png)" \
  "GH_TOKEN=user-token GITHUB_TOKEN= args=pr comment 1 --attach f.png"

# --- outside the bot scope, the wrapper does not change the environment
reset; printf 'user-token' > "$ENTRY"; unset T3CODE_THREAD_ID
GH_TOKEN=caller gh pr comment 1 --attach f.png
check "outside bot scope: caller token" "$(log)" "GH_TOKEN=caller GITHUB_TOKEN= args=pr comment 1 --attach f.png"

# --- no token in the keyring
reset
err=$(gh pr comment 1 --attach f.png 2>&1); status=$?
check "no entry: exit status" "$status" 1
check "no entry: message" "$err" "$no_token"
check "no entry: gh does not run" "$(log)" ""

reset; export STUB_LOOKUP_EMPTY=1
err=$(gh pr comment 1 --attach f.png 2>&1); status=$?
check "empty entry: exit status" "$status" 1
check "empty entry: message" "$err" "$no_token"
check "empty entry: gh does not run" "$(log)" ""

# --- the result of the command and the expiry note
reset; printf 'user-token' > "$ENTRY"; export STUB_GH_EXIT=3
err=$(gh pr comment 1 --attach f.png 2>&1); status=$?
check "rejected token: exit status" "$status" 3
check "rejected token: note" "$err" "$expired"

reset; printf 'user-token' > "$ENTRY"; export STUB_GH_EXIT=3 STUB_VALID_TOKEN=user-token
err=$(gh pr comment 1 --attach f.png 2>&1); status=$?
check "failure with an accepted token: exit status" "$status" 3
check "failure with an accepted token: no note" "$err" ""

reset; printf 'user-token' > "$ENTRY"; export STUB_GH_EXIT=3 STUB_API_STATUS='502 Bad Gateway'
err=$(gh pr comment 1 --attach f.png 2>&1); status=$?
check "server error: exit status" "$status" 3
check "server error: no note" "$err" ""

reset; printf 'user-token' > "$ENTRY"; export STUB_GH_EXIT=3 STUB_API_STATUS=none
err=$(gh pr comment 1 --attach f.png 2>&1); status=$?
check "network error: exit status" "$status" 3
check "network error: no note" "$err" ""

reset; printf 'user-token' > "$ENTRY"
err=$(gh pr comment 1 --attach f.png 2>&1); status=$?
check "success with a rejected token: exit status" "$status" 0
check "success with a rejected token: no note" "$err" ""

# --- gh-attach-token-store
reset; export STUB_VALID_TOKEN=tok STUB_EXPIRY='2027-06-13 18:00:00 UTC'
out=$(printf ' tok\r\n' | store); status=$?
check "store: exit status" "$status" 0
check "store: message" "$out" "Stored the token for octo. It expires on 2027-06-13 18:00:00 UTC."
gh pr comment 1 --attach f.png
check "store: the wrapper uses the stored token" "$(log)" "GH_TOKEN=tok GITHUB_TOKEN= args=pr comment 1 --attach f.png"

reset; export STUB_VALID_TOKEN=tok
check "store: no expiry" "$(printf 'tok' | store)" "Stored the token for octo."

reset; export STUB_VALID_TOKEN=tok STUB_EXPIRY='2027-06-13 18:00:00 UTC' \
  STUB_EXPIRY_HEADER=Github-Authentication-Token-Expiration
check "store: header in other letter case" "$(printf 'tok' | store)" \
  "Stored the token for octo. It expires on 2027-06-13 18:00:00 UTC."

reset; export STUB_VALID_TOKEN=tok
printf 'tok\n' | script -qec gh-attach-token-store /dev/null > /dev/null
gh pr comment 1 --attach f.png
check "store from a terminal: the wrapper uses the stored token" "$(log)" \
  "GH_TOKEN=tok GITHUB_TOKEN= args=pr comment 1 --attach f.png"

reset
out=$(printf '' | store); status=$?
check "store, empty input: exit status" "$status" 1
check "store, empty input: message" "$out" "gh-attach-token-store: no token given"
check "store, empty input: nothing stored" "$(gh pr comment 1 --attach f.png 2>&1)" "$no_token"

reset; export STUB_VALID_TOKEN=tok
out=$(printf 'bad' | store); status=$?
check "store, bad token: exit status" "$status" 1
check "store, bad token: message" "$out" "gh-attach-token-store: GitHub did not accept the token. The script did not store it."
check "store, bad token: nothing stored" "$(gh pr comment 1 --attach f.png 2>&1)" "$no_token"

reset; export STUB_API_STATUS=none
out=$(printf 'tok' | store); status=$?
check "store, network error: exit status" "$status" 1
check "store, network error: message" "$out" "gh-attach-token-store: could not check the token with GitHub. The script did not store it."
check "store, network error: nothing stored" "$(gh pr comment 1 --attach f.png 2>&1)" "$no_token"

reset; export STUB_VALID_TOKEN=tok STUB_STORE_FAIL=1
out=$(printf 'tok' | store); status=$?
check "store, keyring error: exit status" "$status" 1
check "store, keyring error: message" "$out" "gh-attach-token-store: could not write the token to the keyring."

# --- contract with the real gh and GitHub: GH_ATTACH_CONTRACT=1 turns it on.
# It sends one GET /user request with a token that is not valid, and posts nothing.
if [[ -n "${GH_ATTACH_CONTRACT:-}" ]]; then
  response=$(
    # shellcheck source=../bin/common.sh
    source "$T/bin/common.sh"
    REAL_GH=$REAL_GH_FOR_CONTRACT github_user_response github_pat_not_valid
  )
  check "contract: the status line of a 401" "$(head -n 1 <<< "$response")" "HTTP/2.0 401 Unauthorized"
fi

echo
if (( fails )); then echo "$fails failed"; exit 1; fi
echo "all passed"
