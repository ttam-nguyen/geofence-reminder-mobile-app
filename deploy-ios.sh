#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

usage() {
  cat <<'EOF'
Usage: ./deploy-ios.sh [--device UDID]

Builds a Release app for the attached iPhone, installs it, and launches it.

  --device UDID  Target a specific phone when more than one is attached. Get the UDID from
                 `xcrun devicectl list devices`.

Needs .ios-device.env (git-ignored) with IOS_DEVELOPMENT_TEAM and IOS_BUNDLE_ID.
iPhone prerequisites: Settings > Privacy & Security > Developer Mode on, and the computer trusted.
The first launch after installing also needs the developer certificate trusted in
Settings > General > VPN & Device Management.

For Android use ./deploy-android.sh. ./deploy-release.sh dispatches to both.
EOF
}

TARGET_DEVICE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --device)
      TARGET_DEVICE="${2:-}"
      if [ -z "$TARGET_DEVICE" ]; then
        echo "ERROR: --device needs a UDID." >&2
        exit 1
      fi
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

if ! command -v xcodebuild >/dev/null 2>&1; then
  echo "ERROR: xcodebuild not found. Install Xcode and its command line tools." >&2
  exit 1
fi

if [ ! -f "$ROOT/.ios-device.env" ]; then
  echo "ERROR: $ROOT/.ios-device.env is missing." >&2
  echo "It holds IOS_DEVELOPMENT_TEAM and IOS_BUNDLE_ID. See docs/IOS_DEVICE_INSTALL.md." >&2
  exit 1
fi

# shellcheck disable=SC1091
set -a
. "$ROOT/.ios-device.env"
set +a

if [ -z "${IOS_DEVELOPMENT_TEAM:-}" ] || [ -z "${IOS_BUNDLE_ID:-}" ]; then
  echo "ERROR: .ios-device.env must set IOS_DEVELOPMENT_TEAM and IOS_BUNDLE_ID." >&2
  exit 1
fi

# devicectl's state column has been seen as "connected", "connected (no DDI)" and
# "available (paired)", so accept anything physical that is neither unavailable nor missing its
# developer disk image.
detect_ios_device() {
  xcrun devicectl list devices 2>/dev/null \
    | grep "physical" \
    | grep -v "unavailable" \
    | grep -v "no DDI" \
    | grep -oE "[0-9A-F]{8}-[0-9A-F]{16}" \
    | head -1 || true
}

UDID="$TARGET_DEVICE"
if [ -z "$UDID" ]; then
  UDID="$(detect_ios_device)"
fi

if [ -z "$UDID" ]; then
  echo "ERROR: no unlocked iPhone found. Connect it, trust this computer, and turn on" >&2
  echo "       Settings > Privacy & Security > Developer Mode." >&2
  exit 1
fi

echo "=== Source version ==="
grep "APP_VERSION" src/config/version.ts
git log -1 --format="HEAD %h %ad %s" --date=iso 2>/dev/null || true

echo "=== Device: $UDID ==="

# Pods drift as soon as a native dependency is added. Checking timestamps is cheap; a stale Pods
# install otherwise fails with a message about the sandbox and Podfile.lock.
if [ ! -f ios/Podfile.lock ] || [ ios/Podfile.lock -ot ios/Podfile ] || [ ios/Podfile.lock -ot package.json ]; then
  echo "=== Step 1: pod install ==="
  ( cd ios && pod install )
fi

echo "=== Step 2: Build Release for device ==="
LOG="$ROOT/build-ios.log"
if ! ( cd ios && xcodebuild \
    -workspace GPSReminder.xcworkspace \
    -scheme GPSReminder \
    -configuration Release \
    -destination "id=$UDID" \
    -allowProvisioningUpdates \
    DEVELOPMENT_TEAM="$IOS_DEVELOPMENT_TEAM" \
    PRODUCT_BUNDLE_IDENTIFIER="$IOS_BUNDLE_ID" \
    CODE_SIGN_STYLE=Automatic \
    build ) > "$LOG" 2>&1; then
  echo "ERROR: iOS build failed. Last lines of $LOG:" >&2
  tail -30 "$LOG" >&2
  exit 1
fi
echo "Build succeeded (full log: $LOG)"

APP="$(find "$HOME/Library/Developer/Xcode/DerivedData" -maxdepth 5 -path "*Release-iphoneos/*.app" -name "*.app" 2>/dev/null | head -1)"
if [ -z "$APP" ]; then
  echo "ERROR: built app not found in DerivedData." >&2
  exit 1
fi

echo "=== Step 3: Install ==="
xcrun devicectl device install app --device "$UDID" "$APP" 2>&1 | tail -5

echo "=== Step 4: Launch ==="
LAUNCH_OUT=""
LAUNCH_RC=0
LAUNCH_OUT=$(xcrun devicectl device process launch --device "$UDID" "$IOS_BUNDLE_ID" 2>&1) || LAUNCH_RC=$?
echo "$LAUNCH_OUT" | tail -3

if [ "$LAUNCH_RC" -ne 0 ]; then
  # Two different refusals look identical at a glance and need different fixes. "Locked" means the
  # phone is on the lock screen; the trust refusal only appears once it is unlocked.
  if echo "$LAUNCH_OUT" | grep -qiE "not, or could not be, unlocked|BSErrorCodeDescription = Locked"; then
    echo "WARNING: the app installed, but your iPhone is locked." >&2
    echo "         Unlock it, then open PinPing — or run this again." >&2
  else
    echo "WARNING: the app installed, but iOS refused to launch it." >&2
    echo "         On the iPhone: Settings > General > VPN & Device Management > Developer App" >&2
    echo "         > Apple Development: <your email> > Trust." >&2
  fi
fi

echo "=== Done ==="
echo "Bundle id : $IOS_BUNDLE_ID"
