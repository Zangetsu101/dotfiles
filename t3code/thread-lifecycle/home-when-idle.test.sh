#!/usr/bin/env bash
# Tests for home-when-idle.sh. They use a fake adb, so they need no phone.
# Do not run them while a real "maestro test" runs: the script would skip.
#
# Usage: home-when-idle.test.sh [script]
set -uo pipefail
script="${1:-$(dirname "$(realpath "$0")")/home-when-idle.sh}"
tmp=$(mktemp -d)
helper=
trap '[[ -n $helper ]] && kill "$helper" 2>/dev/null; rm -rf "$tmp"' EXIT

cat >"$tmp/adb" <<'ADB'
#!/usr/bin/env bash
case "$*" in
  *get-state) echo device ;;
  *"dumpsys power") printf 'mWakefulness=Awake\nmStayOnWhilePluggedInSetting=0\n  mLastUserActivityTime=1 (%s ms ago)\n' "$((USER_IDLE_MIN * 60000))" ;;
  *resolve-activity*) echo com.launcher/.Home ;;
  *"dumpsys activity activities") echo '  mResumedActivity: ActivityRecord{1 u0 host.exp.exponent/.Main t1}' ;;
  *pidof*) # The app started APP_AGE_MIN minutes ago. The uptime is 100000 s.
    [[ $APP_AGE_MIN == unknown ]] && exit 1
    echo "42 (app name) S $(seq -s ' ' 4 21) $(( (100000 - APP_AGE_MIN * 60) * 100 )) 0 0"
    echo '100000.00 5.00' ;;
  "-s serial shell "*KEYCODE_HOME*"svc power stayon false"*KEYCODE_SLEEP*) echo home+sleep >"$PRESSED" ;;
  *KEYCODE_HOME*) echo "$*" >"$PRESSED" ;;
esac
ADB
chmod +x "$tmp/adb"

failed=0
check() {
  local name=$1 expected=$2 user_idle_min=$3 app_age_min=$4 got=skip
  rm -f "$tmp/pressed"
  PRESSED="$tmp/pressed" USER_IDLE_MIN=$user_idle_min APP_AGE_MIN=$app_age_min ADB="$tmp/adb" \
    T3CODE_HOME="$tmp" XDG_STATE_HOME="$tmp" IDLE_MINUTES=15 \
    bash "$script" serial >/dev/null
  [[ -e $tmp/pressed ]] && got=$(<"$tmp/pressed")
  if [[ $got == "$expected" ]]; then echo "ok   $name"; else echo "FAIL $name: expected $expected, got $got"; failed=1; fi
}
with_process() { # command line, then the check arguments
  (exec -a "$1" sleep 60) &
  helper=$!
  sleep 0.2
  check "${@:2}"
  kill "$helper"; wait "$helper" 2>/dev/null; helper=
}

check 'presses Home and turns the screen off on an old idle app' home+sleep 20 60
check 'skips when the user touched the phone' skip 5 60
check 'skips when the app started 1 minute ago' skip 20 1
check 'presses Home and turns the screen off when the app started 15 minutes ago' home+sleep 20 15
check 'presses Home and turns the screen off when the app age is unknown' home+sleep 20 unknown
with_process 'java maestro.cli.AppKt --device x test flow.yaml' 'skips during a Maestro test' skip 20 60
with_process 'java maestro.cli.AppKt mcp' 'ignores the Maestro MCP server' home+sleep 20 60
exit "$failed"
