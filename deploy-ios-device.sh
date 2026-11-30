#!/usr/bin/env bash
#
# deploy-ios-device.sh — build and install PinPing on a physical iPhone.
#
# Android has deploy-release.sh; this is the iOS equivalent. It signs the app with your own Apple
# ID through Xcode's automatic signing, installs it over USB, and launches it. By default it builds
# the Release configuration, which embeds the JavaScript bundle, so the phone does not need Metro
# or the same Wi-Fi network. `--debug` builds the Debug configuration for live reload instead.
#
# Prerequisites are checked in order and each failure prints the exact fix:
#   1. Xcode + command line tools
#   2. CocoaPods installed and Pods generated
#   3. iPhone connected, paired, unlocked, Developer Mode on
#   4. An Apple Development signing identity in the keychain
#   5. A development team id and a unique bundle id
#
# See docs/IOS_DEVICE_INSTALL.md for the one-time setup, screenshots of where each switch lives,
# and the free-Apple-ID limits (7-day signing, 3 apps).
#
# Usage:
#   ./deploy-ios-device.sh                     # Release build, auto-pick the only iPhone
#   ./deploy-ios-device.sh --debug             # Debug build + Metro (live reload)
#   ./deploy-ios-device.sh --check             # audit the setup, build nothing
#   ./deploy-ios-device.sh --device "iPhone"   # pick one of several connected devices
#   ./deploy-ios-device.sh --team ABCDE12345 --bundle-id com.you.pinping
#
# Environment / .ios-device.env (git-ignored):
#   IOS_DEVELOPMENT_TEAM  Apple team id, 10 characters (Xcode > Settings > Accounts)
#   IOS_BUNDLE_ID         bundle id, default com.gpsreminder.dev
#   IOS_DEVICE            device name or udid, when more than one is connected

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

# macOS ships bash 3.2: no associative arrays, no ${var,,}. Keep this file 3.2-safe.
CONFIG="Release"
DEVICE_QUERY="${IOS_DEVICE:-}"
TEAM="${IOS_DEVELOPMENT_TEAM:-}"
BUNDLE_ID="${IOS_BUNDLE_ID:-com.gpsreminder.dev}"
CHECK_ONLY=0
DERIVED="$ROOT/ios/build/DeviceDerivedData"
WORKSPACE="ios/GPSReminder.xcworkspace"
SCHEME="GPSReminder"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

# Local, git-ignored overrides so the team id does not have to be typed on every run.
if [ -f "$ROOT/.ios-device.env" ]; then
  # shellcheck disable=SC1091
  . "$ROOT/.ios-device.env"
  DEVICE_QUERY="${IOS_DEVICE:-$DEVICE_QUERY}"
  TEAM="${IOS_DEVELOPMENT_TEAM:-$TEAM}"
  BUNDLE_ID="${IOS_BUNDLE_ID:-$BUNDLE_ID}"
fi

usage() {
  # The header comment block above the code, with the leading "# " stripped.
  awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"
}

fail() {
  echo "" >&2
  echo "ERROR: $1" >&2
  shift
  for line in "$@"; do
    echo "  $line" >&2
  done
  exit 1
}

while [ $# -gt 0 ]; do
  case "$1" in
    --debug) CONFIG="Debug" ;;
    --release) CONFIG="Release" ;;
    --check) CHECK_ONLY=1 ;;
    --device) shift; DEVICE_QUERY="${1:-}" ;;
    --team) shift; TEAM="${1:-}" ;;
    --bundle-id) shift; BUNDLE_ID="${1:-}" ;;
    -h|--help) usage; exit 0 ;;
    *) fail "unknown argument: $1" "Run ./deploy-ios-device.sh --help" ;;
  esac
  shift
done

echo "=== PinPing iOS device deploy ==="
echo "Configuration : $CONFIG"
echo "Bundle id     : $BUNDLE_ID"
echo "Team id       : ${TEAM:-<not set>}"
echo ""

# ---------------------------------------------------------------------------
# 1. Toolchain
# ---------------------------------------------------------------------------

echo "=== Step 1: Xcode toolchain ==="
if ! command -v xcodebuild >/dev/null 2>&1; then
  fail "xcodebuild not found." \
    "Install Xcode from the App Store, then run:" \
    "  sudo xcode-select --switch /Applications/Xcode.app/Contents/Developer"
fi
XCODE_VERSION="$(xcodebuild -version 2>/dev/null | head -1 || true)"
if ! command -v xcrun >/dev/null 2>&1 || ! xcrun devicectl --version >/dev/null 2>&1; then
  fail "xcrun devicectl is missing (needs Xcode 15 or newer)." "Installed: ${XCODE_VERSION:-none}"
fi
echo "OK: ${XCODE_VERSION:-Xcode present}"

if [ ! -d node_modules ]; then
  fail "node_modules is missing." "Run: npm install"
fi

# ---------------------------------------------------------------------------
# 2. CocoaPods
# ---------------------------------------------------------------------------

echo ""
echo "=== Step 2: CocoaPods ==="
if [ ! -f "ios/Pods/Pods.xcodeproj/project.pbxproj" ]; then
  if ! command -v pod >/dev/null 2>&1; then
    fail "CocoaPods is not installed and ios/Pods is incomplete." \
      "Install with: sudo gem install cocoapods" \
      "or: brew install cocoapods"
  fi
  echo "ios/Pods is incomplete (Pods.xcodeproj has no project.pbxproj) — running pod install…"
  ( cd ios && pod install ) || fail "pod install failed." "Fix the error above, then re-run this script."
fi
echo "OK: Pods generated"

# ---------------------------------------------------------------------------
# 3. The iPhone
# ---------------------------------------------------------------------------

echo ""
echo "=== Step 3: iPhone ==="
DEVICES_JSON="$TMP_DIR/devices.json"
if ! xcrun devicectl list devices --json-output "$DEVICES_JSON" >/dev/null 2>&1; then
  fail "devicectl could not list devices." "Open Xcode once, accept its licence, then retry."
fi

# Pick the device and print its details: "identifier<TAB>name<TAB>udid<TAB>os<TAB>developerMode".
DEVICE_INFO="$(python3 - "$DEVICES_JSON" "$DEVICE_QUERY" <<'PY'
import json, sys

path, query = sys.argv[1], sys.argv[2]
with open(path) as handle:
    payload = json.load(handle)

candidates = []
for device in payload.get('result', {}).get('devices', []):
    hardware = device.get('hardwareProperties', {})
    if hardware.get('platform') != 'iOS':
        continue
    # Simulators report platform iOS too; only a real phone can be installed on.
    if hardware.get('reality') != 'physical':
        continue
    connection = device.get('connectionProperties', {})
    if connection.get('pairingState') != 'paired':
        continue
    props = device.get('deviceProperties', {})
    candidates.append({
        'identifier': device.get('identifier', ''),
        'name': props.get('name', ''),
        'udid': hardware.get('udid', ''),
        'os': props.get('osVersionNumber', '?'),
        'model': hardware.get('marketingName', hardware.get('productType', 'iPhone')),
        'boot': props.get('bootState', '?'),
    })

if query:
    lowered = query.lower()
    matches = [
        device for device in candidates
        if lowered in device['name'].lower()
        or lowered == device['udid'].lower()
        or lowered == device['identifier'].lower()
    ]
else:
    matches = candidates

if len(matches) > 1:
    print('MULTIPLE')
    for device in matches:
        print('\t'.join([device['identifier'], device['name'], device['udid'], device['os'], device['model'], device['boot']]))
    sys.exit(0)

if not matches:
    print('NONE')
    sys.exit(0)

device = matches[0]
print('\t'.join([device['identifier'], device['name'], device['udid'], device['os'], device['model'], device['boot']]))
PY
)"

case "$DEVICE_INFO" in
  NONE)
    if [ -n "$DEVICE_QUERY" ]; then
      fail "no paired iPhone matches '$DEVICE_QUERY'." \
        "Run 'xcrun devicectl list devices' to see the exact name, or drop --device."
    fi
    fail "no paired iPhone found." \
      "Connect the iPhone with a USB cable and unlock it." \
      "Tap 'Trust' on the phone when the 'Trust This Computer?' alert appears." \
      "Check it appears in: xcrun devicectl list devices" \
      "If it never appears: iPhone > Settings > Privacy & Security > Developer Mode (turn on later), and try another cable/port."
    ;;
  MULTIPLE*)
    echo "More than one iPhone is connected. Pick one with --device:" >&2
    echo "$DEVICE_INFO" | tail -n +2 | while IFS="$(printf '\t')" read -r id name udid os model; do
      echo "  --device \"$name\"   ($model, iOS $os, udid $udid)" >&2
    done
    exit 1
    ;;
esac

IFS="$(printf '\t')" read -r DEVICE_ID DEVICE_NAME DEVICE_UDID DEVICE_OS DEVICE_MODEL DEVICE_BOOT <<EOF
$DEVICE_INFO
EOF

echo "Device: $DEVICE_NAME — $DEVICE_MODEL, iOS $DEVICE_OS"
echo "UDID  : $DEVICE_UDID"

if [ "$DEVICE_BOOT" != "booted" ]; then
  fail "$DEVICE_NAME is not unlocked and ready (boot state: $DEVICE_BOOT)." \
    "Turn the phone on and unlock it, then re-run this script."
fi

# Developer Mode is a hard requirement on iOS 16+: without it devicectl cannot install anything.
DETAILS_JSON="$TMP_DIR/details.json"
xcrun devicectl device info details --device "$DEVICE_ID" --json-output "$DETAILS_JSON" >/dev/null 2>&1 || true
DEVELOPER_MODE="$(python3 - "$DETAILS_JSON" <<'PY'
import json, sys
try:
    with open(sys.argv[1]) as handle:
        payload = json.load(handle)
    print(payload.get('result', {}).get('deviceProperties', {}).get('developerModeStatus', 'unknown'))
except Exception:
    print('unknown')
PY
)"

if [ "$DEVELOPER_MODE" != "enabled" ]; then
  MODE_HELP=(
    "On the phone:"
    "  1. Open Settings > Privacy & Security > Developer Mode."
    "  2. Turn Developer Mode on."
    "  3. Tap Restart, then unlock the phone."
    "  4. After the restart, tap 'Turn On' and enter the passcode."
    "The toggle only appears after the phone has been connected to Xcode once."
    "Then re-run this script."
  )
  if [ "$CHECK_ONLY" = "1" ]; then
    echo "BLOCKED: Developer Mode is off on $DEVICE_NAME."
    printf '  %s\n' "${MODE_HELP[@]}"
  else
    fail "Developer Mode is off on $DEVICE_NAME (detected: $DEVELOPER_MODE)." "${MODE_HELP[@]}"
  fi
else
  echo "OK: Developer Mode is on"
fi

if [ "$CHECK_ONLY" = "1" ]; then
  echo ""
  echo "Device checks finished. Run without --check to build and install."
fi

# ---------------------------------------------------------------------------
# 4. Signing identity
# ---------------------------------------------------------------------------

echo ""
echo "=== Step 4: Signing identity ==="
if ! security find-identity -v -p codesigning 2>/dev/null | grep -qE "Apple Development|iPhone Developer"; then
  IDENTITY_HELP=(
    "One-time setup (free Apple ID works):"
    "  1. Open Xcode > Settings > Accounts."
    "  2. Click '+' and sign in with your Apple ID."
    "  3. Select the account, click 'Manage Certificates', click '+' and add 'Apple Development'."
    "  4. Open $WORKSPACE, select the GPSReminder target, then"
    "     Signing & Capabilities > check 'Automatically manage signing' and pick your Team."
    "Full walkthrough: docs/IOS_DEVICE_INSTALL.md"
    "Then re-run this script."
  )
  # Xcode can mint the certificate on the first build, but only when an Apple ID account exists.
  # With no account and no identity there is nothing xcodebuild can do.
  if defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier >/dev/null 2>&1; then
    echo "WARN: no signing identity yet; Xcode will create one on the first build (account found)."
  elif [ "$CHECK_ONLY" = "1" ]; then
    echo "BLOCKED: no Apple Development identity in the keychain."
    printf '  %s\n' "${IDENTITY_HELP[@]}"
  else
    fail "no Apple Development signing identity and no Apple ID in Xcode." "${IDENTITY_HELP[@]}"
  fi
else
  echo "OK: Apple Development identity found"
fi

if [ -z "$TEAM" ]; then
  if [ -t 0 ] && [ "$CHECK_ONLY" != "1" ]; then
    echo ""
    echo "Your Apple team id is the 10-character value Xcode shows under"
    echo "Settings > Accounts > (your Apple ID) > Team ID."
    printf "Enter it now (or set IOS_DEVELOPMENT_TEAM): "
    read -r TEAM
  fi
  if [ -z "$TEAM" ]; then
    if [ "$CHECK_ONLY" = "1" ]; then
      echo "WARN: no development team id set."
      echo "  Set it once in .ios-device.env:  IOS_DEVELOPMENT_TEAM=ABCDE12345"
    else
      fail "no development team id." \
        "Set it once in .ios-device.env:  IOS_DEVELOPMENT_TEAM=ABCDE12345" \
        "or pass --team ABCDE12345."
    fi
  fi
fi

# A team id is always 10 upper-case characters. Fail here instead of 500 lines into xcodebuild.
case "$TEAM" in
  '') ;;
  [A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9][A-Z0-9])
    echo "OK: team $TEAM"
    ;;
  *) fail "invalid team id '$TEAM'." "It must be 10 letters/digits, e.g. ABCDE12345." ;;
esac

if [ "$CHECK_ONLY" = "1" ]; then
  echo ""
  echo "=== Check finished ==="
  echo "Fix anything marked BLOCKED above, then run ./deploy-ios-device.sh to install."
  exit 0
fi

# ---------------------------------------------------------------------------
# 5. Build
# ---------------------------------------------------------------------------

echo ""
echo "=== Step 5: Build ($CONFIG) ==="
if [ "$CONFIG" = "Debug" ]; then
  # The Debug app loads JS from Metro. Check it, start it once if it is missing.
  if curl -sf --max-time 2 http://localhost:8081/status >/dev/null 2>&1; then
    echo "Metro is already running on port 8081"
  else
    echo "Starting Metro (log: /tmp/pinping-metro.log)…"
    nohup npx react-native start --port 8081 > /tmp/pinping-metro.log 2>&1 &
    METRO_STARTED=0
    while [ "$METRO_STARTED" -lt 30 ]; do
      if curl -sf --max-time 2 http://localhost:8081/status >/dev/null 2>&1; then
        break
      fi
      METRO_STARTED=$((METRO_STARTED + 1))
      sleep 1
    done
    if ! curl -sf --max-time 2 http://localhost:8081/status >/dev/null 2>&1; then
      tail -20 /tmp/pinping-metro.log >&2 || true
      fail "Metro did not start." "Run 'npm start' in another terminal, then re-run with --debug."
    fi
  fi
fi

mkdir -p "$DERIVED"
BUILD_LOG="$DERIVED/xcodebuild-$CONFIG.log"
echo "Log: $BUILD_LOG"

# Automatic signing: Xcode creates the development certificate and provisioning profile, and
# registers this iPhone with the team, as long as the Apple ID is signed in under Xcode > Accounts.
set +e
xcodebuild \
  -workspace "$WORKSPACE" \
  -scheme "$SCHEME" \
  -configuration "$CONFIG" \
  -destination "id=$DEVICE_ID" \
  -derivedDataPath "$DERIVED" \
  -allowProvisioningUpdates \
  -allowProvisioningDeviceRegistration \
  DEVELOPMENT_TEAM="$TEAM" \
  CODE_SIGN_STYLE=Automatic \
  PRODUCT_BUNDLE_IDENTIFIER="$BUNDLE_ID" \
  build > "$BUILD_LOG" 2>&1
BUILD_STATUS=$?
set -e

if [ "$BUILD_STATUS" -ne 0 ]; then
  echo ""
  echo "--- Last 30 lines of the build log ---" >&2
  tail -30 "$BUILD_LOG" >&2
  echo "--------------------------------------" >&2
  if grep -qE "No profiles for|requires a development team|No signing certificate|Provisioning profile" "$BUILD_LOG"; then
    fail "signing failed (the build itself is fine)." \
      "Most likely cause: the Apple ID is not signed in under Xcode > Settings > Accounts," \
      "or the target's signing team is different from $TEAM." \
      "Open $WORKSPACE, select the GPSReminder target, and under Signing & Capabilities" \
      "check 'Automatically manage signing' with Team $TEAM." \
      "Free Apple IDs also cannot use Push Notifications, App Groups, iCloud or In-App Purchase entitlements."
  fi
  fail "the build failed. Full log: $BUILD_LOG"
fi
echo "OK: build succeeded"

APP_PATH="$DERIVED/Build/Products/$CONFIG-iphoneos/$SCHEME.app"
if [ ! -d "$APP_PATH" ]; then
  fail "the build reported success but $APP_PATH does not exist." \
    "Check $BUILD_LOG, or clean with: rm -rf $DERIVED"
fi

# Read the id from the built app rather than trusting the override: a mismatch here makes the
# launch step fail with a confusing "application not found" error.
BUILT_BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP_PATH/Info.plist" 2>/dev/null || echo "$BUNDLE_ID")"
echo "Built bundle id: $BUILT_BUNDLE_ID"

# ---------------------------------------------------------------------------
# 6. Install and launch
# ---------------------------------------------------------------------------

echo ""
echo "=== Step 6: Install on $DEVICE_NAME ==="
if ! xcrun devicectl device install app --device "$DEVICE_ID" "$APP_PATH"; then
  fail "install failed." \
    "Common causes:" \
    "  • The phone is locked — unlock it and re-run." \
    "  • The app id differs from the profile: delete the app on the phone and re-run." \
    "  • Free Apple ID limit reached (3 apps per device) — delete another sideloaded app."
fi

echo ""
echo "=== Step 7: Launch ==="
xcrun devicectl device process launch --device "$DEVICE_ID" --terminate-existing "$BUILT_BUNDLE_ID" \
  || echo "Launch failed. Open PinPing by tapping its icon on the phone."

cat <<EOF

=== Done ===
Installed $BUILT_BUNDLE_ID on $DEVICE_NAME.

If PinPing does not open, tap its icon on the phone and look for the trust prompt:
"Untrusted Developer" means this is the first launch of an app signed by your Apple ID.
  1. On the iPhone: Settings > General > VPN & Device Management.
  2. Tap your Apple ID under "Developer App".
  3. Tap "Trust <your Apple ID>", confirm, then open the app again.

Free Apple ID limits:
  • The signature expires after 7 days. The app then refuses to open — re-run this script.
  • At most 3 sideloaded apps per device.
  • Push Notifications, App Groups, iCloud and In-App Purchase are not available.
Release builds work without a cable or Metro after install. Debug builds need Metro on port 8081
and the phone on the same Wi-Fi (set the Mac's address in the app's Dev Menu if asked).

iOS limitations of this build (tracked as K-014/K-018/K-021):
  • Background geofencing is not verified on iOS; Info.plist has no UIBackgroundModes entry and
    GeofencingManager does not persist transitions yet. Test arrivals with the app in the
    foreground. Android is the verified platform.
EOF
