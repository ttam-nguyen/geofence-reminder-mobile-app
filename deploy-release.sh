#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

# Optional: pass --diagnostics to build a debuggable release APK, which allows
# `scripts/pull-diagnostics.sh` to read the app database with `adb run-as`.
# A plain string, not an array: macOS ships bash 3.2, where expanding an empty
# array under `set -u` fails with "GRADLE_ARGS[@]: unbound variable".
GRADLE_ARGS=""
if [ "${1:-}" = "--diagnostics" ]; then
  GRADLE_ARGS="-Pdiagnostics"
  echo "=== Diagnostics build: release APK will be debuggable ==="
fi

# A Play upload must be signed with the upload key. Without those properties gradle silently falls
# back to the debug key, which Play rejects — and worse, installs built with a different signature
# cannot be updated. Refuse early instead of producing an unusable bundle.
if [ "${1:-}" = "--upload" ]; then
  UPLOAD_PROPS="$HOME/.gradle/gradle.properties"
  MISSING=""
  for KEY in PINPING_UPLOAD_STORE_FILE PINPING_UPLOAD_STORE_PASSWORD PINPING_UPLOAD_KEY_ALIAS PINPING_UPLOAD_KEY_PASSWORD; do
    grep -q "^${KEY}=" "$UPLOAD_PROPS" 2>/dev/null || MISSING="${MISSING} ${KEY}"
  done
  if [ -n "$MISSING" ]; then
    echo "ERROR: refusing to build an upload bundle. Missing in $UPLOAD_PROPS:${MISSING}" >&2
    echo "See docs/STORE_PUBLISHING_KIT.md section 4." >&2
    exit 1
  fi
  echo "=== Upload build: signed with the upload key ==="

  # A Play upload is an AAB, not an APK, and it is not installed on a device. The React Native gradle
  # plugin produces the JS bundle and assets for the release bundle itself, so this path stops here.
  echo "=== Step 1: Bundle AAB for Play ==="
  cd android
  ./gradlew bundleRelease
  cd ..

  AAB=$(find android/app/build/outputs/bundle/release -name "*.aab" | head -1)
  if [ -z "$AAB" ]; then
    echo "ERROR: no .aab produced in android/app/build/outputs/bundle/release/" >&2
    exit 1
  fi

  echo "=== Bundle ready ==="
  echo "File    : $ROOT/$AAB"
  echo "Size    : $(du -h "$AAB" | cut -f1)"
  echo "Version : $(grep -oE "[0-9]+\.[0-9]+\.[0-9]+" src/config/version.ts | head -1)"
  echo "Upload to Play Console → Testing → Open testing → Create new release."
  exit 0
fi

# Fail loudly if the working tree is older than the code the user expects to test.
echo "=== Source version ==="
grep "APP_VERSION" src/config/version.ts
git log -1 --format="HEAD %h %ad %s" --date=iso 2>/dev/null || true

echo "=== Step 1: Bundle JS ==="
npx react-native bundle \
  --platform android \
  --dev false \
  --entry-file index.js \
  --bundle-output android/app/build/generated/assets/react/release/index.android.bundle \
  --assets-dest android/app/build/generated/res/react/release

echo "=== Step 2: Assemble release APK ==="
cd android
./gradlew app:assembleRelease ${GRADLE_ARGS}

# Find the actual APK (may vary by ABI config)
APK=$(find app/build/outputs/apk/release -name "*.apk" | head -1)
if [ -z "$APK" ]; then
  echo "ERROR: No APK found in app/build/outputs/apk/release/"
  exit 1
fi
cd ..

echo "=== Step 3: Install as update (keeps app data) ==="
# Check for a device first. Without this, a flaky USB connection looks like an install failure
# and falls through to the uninstall branch, which would destroy user data for no reason.
if ! adb get-state >/dev/null 2>&1; then
  echo "ERROR: no device attached — nothing installed, no data touched." >&2
  exit 1
fi

INSTALL_OUTPUT=$(adb install -r "$ROOT/android/$APK" 2>&1 || true)
echo "$INSTALL_OUTPUT"

if echo "$INSTALL_OUTPUT" | grep -q "Success"; then
  echo "Updated in place — app data preserved."
elif echo "$INSTALL_OUTPUT" | grep -qiE "signatures do not match|INSTALL_FAILED_UPDATE_INCOMPATIBLE|INSTALL_FAILED_VERSION_DOWNGRADE|INSTALL_PARSE_FAILED|INSTALL_FAILED_INVALID_APK"; then
  echo "=== Step 4: Fallback — uninstall, then fresh install ==="
  echo "WARNING: uninstall drops the app's data (reminders and saved settings)."
  adb uninstall com.gpsreminder || true
  adb install "$ROOT/android/$APK"
else
  echo "ERROR: install failed for a device/transport reason. Nothing was uninstalled; data intact." >&2
  exit 1
fi

echo "=== Step 5: Verify the installed build ==="
INSTALLED_VERSION=$(grep -oE "[0-9]+\.[0-9]+\.[0-9]+" src/config/version.ts | head -1)
ADB_STAMP=$(adb shell dumpsys package com.gpsreminder 2>/dev/null | grep -E "lastUpdateTime" | head -1 | tr -d '\r')
echo "Expected app version : v${INSTALLED_VERSION}"
echo "Device package state : ${ADB_STAMP:-unknown}"
echo "Check Settings > About shows v${INSTALLED_VERSION}."
