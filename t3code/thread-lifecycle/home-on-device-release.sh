#!/usr/bin/env bash
# Press Home on an Android device when T3 Code releases it.
#
# T3 Code writes device/targets/<session>/agent-device-launcher.mjs when a
# thread opens a device. The launcher holds "--serial","<serial>". T3 Code
# removes the folder when the device closes (device_close, the settle hook,
# the Device panel, or a T3 restart). This script watches that folder. When
# no launcher holds the serial any more, it sends KEYCODE_HOME with adb.
#
# Usage: home-on-device-release.sh <serial>
set -uo pipefail

serial="${1:?Usage: home-on-device-release.sh <serial>}"
targets="${T3CODE_HOME:-$HOME/.t3}/userdata/device/targets"
adb="${ADB:-$HOME/Android/Sdk/platform-tools/adb}"

mkdir -p "$targets"

is_held() {
  grep -qsF "\"--serial\",\"$serial\"" "$targets"/*/agent-device-launcher.mjs
}

held=false
is_held && held=true
echo "Watching $targets for serial $serial (held=$held)."

# Rescan on each change, and every 5 seconds in case an event was missed.
while true; do
  read -r -t 5 _event
  status=$?
  # A status above 128 is a timeout. Any other failure means inotifywait
  # stopped, so exit and let systemd restart the script.
  if (( status != 0 && status <= 128 )); then exit 1; fi
  if is_held; then
    held=true
  elif [[ $held == true ]]; then
    held=false
    # Also turn off "Stay awake while charging", so the screen timeout works.
    if "$adb" -s "$serial" shell 'input keyevent KEYCODE_HOME && svc power stayon false'; then
      echo "Released $serial: pressed Home and turned off stay-awake."
    else
      echo "Released $serial: adb failed (device not connected?)."
    fi
  fi
done < <(inotifywait -mrq -e create,close_write,delete,moved_from,moved_to "$targets")
