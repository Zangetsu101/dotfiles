#!/usr/bin/env bash
# Press Home on an Android device, turn off stay-awake and turn the screen off.
# Prints the result after <label>.
set -uo pipefail

usage='Usage: home-and-sleep.sh <serial> <label>'
serial="${1:?$usage}"
label="${2:?$usage}"
adb="${ADB:-$HOME/Android/Sdk/platform-tools/adb}"

# Turn off "Stay awake while charging", so the screen timeout works after the
# next wake.
if "$adb" -s "$serial" shell 'input keyevent KEYCODE_HOME && svc power stayon false && input keyevent KEYCODE_SLEEP'; then
  echo "$label: pressed Home, turned off stay-awake and turned the screen off."
else
  echo "$label: adb failed (device not connected?)."
  exit 1
fi
