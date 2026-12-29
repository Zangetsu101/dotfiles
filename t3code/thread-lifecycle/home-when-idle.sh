#!/usr/bin/env bash
# Press Home on an Android device that sat idle outside a T3 Code session,
# and turn its screen off.
#
# home-on-device-release.sh presses Home only when a T3 session releases the
# device. An app that something else opened (expo start, a direct adb
# command) can hold a screen wake lock and keep the screen on for hours.
# This script presses Home when all of these are true:
#   - no T3 session holds the device (a session with no thread does not count),
#   - the screen is on,
#   - the launcher is not in the foreground,
#   - nobody touched the device for IDLE_MINUTES,
#   - no "maestro test" runs on this computer,
#   - the app in the foreground started at least IDLE_MINUTES ago.
# Android does not always count the actions of a test as user activity. The
# last two conditions keep the script from interrupting a test.
# After Home, the app drops its wake lock, so it does not keep the screen on
# after the next wake.
#
# Usage: home-when-idle.sh <serial>
# Env:   IDLE_MINUTES (default 15)
set -uo pipefail

serial="${1:?Usage: home-when-idle.sh <serial>}"
idle_ms=$(( ${IDLE_MINUTES:-15} * 60000 ))
targets="${T3CODE_HOME:-$HOME/.t3}/userdata/device/targets"
adb="${ADB:-$HOME/Android/Sdk/platform-tools/adb}"

# release-idle-devices.mjs writes the sessions that no thread owns to this
# file. Nothing can release them, so they do not count as holders.
orphans="${XDG_STATE_HOME:-$HOME/.local/state}/t3-thread-lifecycle/orphan-device-sessions"
for launcher in "$targets"/*/agent-device-launcher.mjs; do
  [[ -f $launcher ]] || continue
  session=$(basename "$(dirname "$launcher")")
  if grep -qxsF "$session" "$orphans"; then continue; fi
  if grep -qsF "\"--serial\",\"$serial\"" "$launcher"; then
    exit 0 # A T3 session holds the device. The release flow handles it.
  fi
done
# Match only "maestro test". The Maestro MCP server can run for days.
if pgrep -f 'maestro\.cli\.AppKt .*\btest\b' >/dev/null; then exit 0; fi
if [[ $("$adb" -s "$serial" get-state 2>/dev/null) != device ]]; then
  exit 0 # The device is not connected.
fi

power=$("$adb" -s "$serial" shell dumpsys power)
grep -q 'mWakefulness=Awake' <<<"$power" || exit 0

# The line looks like "mLastUserActivityTime=751730658 (30868502 ms ago)".
ago=$(sed -nE 's/^ *mLastUserActivityTime=[0-9]+ \(([0-9]+) ms ago\).*/\1/p' <<<"$power")
if [[ -z $ago ]]; then
  echo "$serial: cannot read the last user activity time."
  exit 1
fi
(( ago >= idle_ms )) || exit 0

home=$("$adb" -s "$serial" shell cmd package resolve-activity --brief \
  -c android.intent.category.HOME -a android.intent.action.MAIN | tail -1 | tr -d '\r')
top=$("$adb" -s "$serial" shell dumpsys activity activities | grep -m1 mResumedActivity)
if [[ -n $home && $top == *"${home%%/*}/"* ]]; then
  # The launcher is already in the foreground. Stay-awake can still keep
  # the screen on, so turn it off if it is set.
  if [[ $(grep -oE 'mStayOnWhilePluggedInSetting=[0-9]+' <<<"$power") != *=0 ]]; then
    "$adb" -s "$serial" shell svc power stayon false
    echo "$serial: idle $(( ago / 60000 )) min on the launcher: turned off stay-awake."
  fi
  exit 0
fi

app=$(sed -nE 's/.* u0 ([^ /]+)\/.*/\1/p' <<<"$top")
if [[ -n $app ]]; then
  # Field 22 of /proc/<pid>/stat is the start time in 1/100 s after boot. The
  # sed command removes the first two fields, because the name can hold spaces.
  age_ms=$("$adb" -s "$serial" shell "pid=\$(pidof -s $app) && cat /proc/\$pid/stat /proc/uptime" |
    sed 's/^.*) //' | awk 'NR == 1 { start = $20 } NR == 2 { printf "%d", $1 * 1000 - start * 10 }')
  # If the age is unknown, continue and press Home.
  if [[ -n $age_ms ]] && (( age_ms < idle_ms )); then exit 0; fi
fi
# Also turn off "Stay awake while charging", so the screen timeout works
# after the next wake.
"$adb" -s "$serial" shell 'input keyevent KEYCODE_HOME && svc power stayon false && input keyevent KEYCODE_SLEEP'
echo "$serial: idle $(( ago / 60000 )) min with ${app:-an app} in front: pressed Home, turned off stay-awake and turned the screen off."
