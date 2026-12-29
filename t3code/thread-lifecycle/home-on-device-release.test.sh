#!/usr/bin/env bash
# Tests for home-on-device-release.sh. They use a fake adb, so they need no phone.
#
# Usage: home-on-device-release.test.sh [script]
set -uo pipefail
script="${1:-$(dirname "$(realpath "$0")")/home-on-device-release.sh}"
tmp=$(mktemp -d)
watcher=
trap '[[ -n $watcher ]] && { pkill -P "$watcher"; kill "$watcher"; } 2>/dev/null; rm -rf "$tmp"' EXIT

cat >"$tmp/adb" <<'ADB'
#!/usr/bin/env bash
case "$*" in
  "-s serial shell "*KEYCODE_HOME*"svc power stayon false"*KEYCODE_SLEEP*) echo home+sleep >"$PRESSED" ;;
  *) echo "$*" >"$PRESSED" ;;
esac
ADB
chmod +x "$tmp/adb"

targets="$tmp/userdata/device/targets"
for session in t3-a t3-b; do
  mkdir -p "$targets/$session"
  echo '"--serial","serial"' >"$targets/$session/agent-device-launcher.mjs"
done

failed=0
check() { # name, expected (home+sleep|skip), seconds to wait for a key press
  local got=skip
  for ((i = 0; i < $3 * 10; i++)); do
    [[ -s $tmp/pressed ]] && { got=$(<"$tmp/pressed"); break; }
    sleep 0.1
  done
  if [[ $got == "$2" ]]; then echo "ok   $1"; else echo "FAIL $1: expected $2, got $got"; failed=1; fi
}

PRESSED="$tmp/pressed" ADB="$tmp/adb" T3CODE_HOME="$tmp" bash "$script" serial >"$tmp/log" 2>&1 &
watcher=$!
for ((i = 0; i < 50; i++)); do grep -q 'held=true' "$tmp/log" && break; sleep 0.1; done

rm -r "$targets/t3-a"
check 'skips while another session holds the phone' skip 2
rm -r "$targets/t3-b"
# The script scans every 5 seconds when it misses a file event.
check 'presses Home and turns the screen off after the last release' home+sleep 8
rm "$tmp/pressed"
# Wait longer than one scan.
check 'does not press again after the release' skip 7
exit "$failed"
