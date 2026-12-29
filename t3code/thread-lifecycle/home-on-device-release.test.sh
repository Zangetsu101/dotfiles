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

mkfifo "$tmp/pressed" "$tmp/log"
exec {pressed}<>"$tmp/pressed" {log}<>"$tmp/log"

rescan_seconds=5
failed=0
check() {
  local name=$1 expected=$2 wait_seconds=$3 got
  read -r -t "$wait_seconds" got <&"$pressed" || got=skip
  if [[ $got == "$expected" ]]; then echo "ok   $name"; else echo "FAIL $name: expected $expected, got $got"; failed=1; fi
}

PRESSED="$tmp/pressed" ADB="$tmp/adb" T3CODE_HOME="$tmp" bash "$script" serial >"$tmp/log" &
watcher=$!
read -r -t 5 started <&"$log"
[[ $started == *held=true* ]] || { echo "FAIL the script did not find the sessions: $started"; exit 1; }

rm -r "$targets/t3-a"
check 'skips while another session holds the phone' skip 2
rm -r "$targets/t3-b"
check 'presses Home and turns the screen off after the last release' home+sleep $((rescan_seconds + 3))
check 'does not press again after the release' skip $((rescan_seconds + 2))
exit "$failed"
