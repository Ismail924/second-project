#!/bin/bash
# Simulator-only App Store captures. No signing, uploading, or modifying checkout files.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd -P)
root=$PWD/rivaya-next
[[ "$(uname -s)" == Darwin && -f "$root/ios/project.yml" && $# == 1 ]] || { echo "Run on macOS, from the repository root: bash $0 OUTPUT" >&2; exit 1; }
for cmd in node xcrun xcodebuild xcodegen ffmpeg ffprobe; do command -v "$cmd" >/dev/null; done
for code in seed.js scene.js movie.js harness-ios.cjs; do test -s "$here/$code"; done
if [[ -n ${ASC_KEY_P8_BASE64:-} || -n ${APPLE_CERTIFICATE_P12_BASE64:-} ]]; then echo 'Do not expose signing material to the simulator capture job.' >&2; exit 1; fi
mkdir -p "$1"
out=$(cd "$1" && pwd -P)
tmp=$(mktemp -d "${TMPDIR:-/tmp}/rivaya-capture.XXXXXXXX")
udid=
cleanup(){
  if [[ -n $udid ]]; then
    xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true
    xcrun simctl delete "$udid" >/dev/null 2>&1 || true
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
trip="$tmp/rivaya-next"
mkdir -p "$trip/app/src/main/assets"
ditto "$root/ios" "$trip/ios"
ditto "$root/app/src/main/assets" "$trip/app/src/main/assets"
touch "$trip/.simulator-copy"
node "$here/harness-ios.cjs" prepare "$trip"
cd "$trip/ios"
xcodegen generate
udid=$(node "$here/harness-ios.cjs" create)
[[ $udid =~ ^[0-9A-Fa-f-]{36}$ ]] || { echo 'No compatible iOS runtime installed' >&2; exit 1; }
echo "Booting dedicated capture simulator $udid"
xcrun simctl boot "$udid"
xcodebuild -project Rivaya.xcodeproj -scheme Rivaya -configuration Debug -sdk iphonesimulator \
  -destination "platform=iOS Simulator,id=$udid" -derivedDataPath "$tmp/dd" CODE_SIGNING_ALLOWED=NO \
  COMPILER_INDEX_STORE_ENABLE=NO build > "$tmp/build.log" 2>&1 || { tail -100 "$tmp/build.log"; exit 1; }
xcrun simctl bootstatus "$udid"
xcrun simctl ui "$udid" appearance dark
xcrun simctl status_bar "$udid" override --time 9:41 --wifiMode active --wifiBars 3 --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100 || \
  xcrun simctl status_bar "$udid" override --time 9:41
app="$tmp/dd/Build/Products/Debug-iphonesimulator/Rivaya.app"
test -s "$app/assets/rv-sim-driver.js"
xcrun simctl install "$udid" "$app"
node "$here/harness-ios.cjs" capture "$udid" "$tmp" "$out"
