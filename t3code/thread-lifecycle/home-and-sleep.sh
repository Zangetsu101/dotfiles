#!/usr/bin/env bash
# Press Home on an Android device and turn its screen off.
# Exits with the status of adb.
#
# Usage: home-and-sleep.sh <serial>
set -uo pipefail

serial="${1:?Usage: home-and-sleep.sh <serial>}"
adb="${ADB:-$HOME/Android/Sdk/platform-tools/adb}"

# Also turn off "Stay awake while charging", so the screen timeout works
# after the next wake.
"$adb" -s "$serial" shell 'input keyevent KEYCODE_HOME && svc power stayon false && input keyevent KEYCODE_SLEEP'
