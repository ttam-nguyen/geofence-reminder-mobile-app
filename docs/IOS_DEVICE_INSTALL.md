# Installing on a physical iPhone

For local testing only. `./deploy-ios.sh` drives Xcode and `devicectl` for you; the commands below
are what it runs, and are here for when you need to run one step by hand.

Verified 2026-12-07 on an iPhone 18 Pro attached to the build Mac, Xcode 27.2, CocoaPods 1.16.2.

**Read the limitations at the end before drawing conclusions from a test.**

---

## 0. The quick path

```bash
./deploy-ios.sh
```

That resolves the attached iPhone, runs `pod install` when `package.json` or `Podfile` is newer than
`Podfile.lock`, builds Release, installs, and launches. `--device <UDID>` picks a specific phone when
several are attached. Two diagnostics it prints that are easy to confuse:

- `your iPhone is locked` — unlock it and open the app, or run the command again.
- `iOS refused to launch it` — the developer certificate is not trusted yet; see step 1.3.

Android is a separate script: `./deploy-android.sh` (also `--diagnostics`). `./deploy-release.sh`
still works as a dispatcher and forwards to the right one. See `docs/SCRIPTS.md`.

## 1. One-time setup on the iPhone

1. **Settings → Privacy & Security → Developer Mode → On**, then restart the phone and confirm. The
   toggle only appears after the phone has been connected to Xcode once.
2. Plug in via USB, tap **Trust This Computer** → Trust.
3. After the first install, the app refuses to launch until the certificate is trusted:
   **Settings → General → VPN & Device Management → Developer App → Apple Development: <your email>
   → Trust**.

Step 3 is the one that catches people out. The install succeeds and the launch fails with
`invalid code signature ... its profile has not been explicitly trusted by the user`.

## 2. One-time setup on the Mac

Xcode → Settings → Accounts → add the Apple ID that will sign the build.

Confirm a signing identity exists:

```bash
security find-identity -v -p codesigning
```

You want one line like `"Apple Development: you@example.com (XXXXXXXXXX)"`. The 10-character team ID
is in the certificate:

```bash
security find-certificate -c "Apple Development: you@example.com" -p \
  | openssl x509 -noout -subject | tr '/' '\n' | grep OU=
```

## 2b. Local settings: `.ios-device.env`

Team ID and bundle ID are machine-local, not repo facts, so they live in `.ios-device.env` at the
project root. It is git-ignored — do not commit it.

```bash
IOS_DEVELOPMENT_TEAM=P75286T5U2
IOS_BUNDLE_ID=com.gpsreminder.dev
```

Source it before the build so the command below stays copy-pasteable:

```bash
set -a; . ../.ios-device.env; set +a   # from inside ios/
```

## 3. Pods

Run this after any change to native dependencies — adding an npm package with native code makes
`Pods` and `Podfile.lock` disagree, and Xcode then fails with
`The sandbox is not in sync with the Podfile.lock`:

```bash
cd ios && pod install
```

`ios/Podfile` carries a `post_install` hook that raises any pod declaring an iOS deployment target
below 15.0. Xcode 27 will not build anything lower, and some pods still declare 13.0.

## 4. Build for the device

`Release` bundles the JS, so no Metro server is needed.

```bash
cd ios
set -a; . ../.ios-device.env; set +a

xcodebuild -workspace GPSReminder.xcworkspace -scheme GPSReminder -configuration Release \
  -destination 'id=<DEVICE_UDID>' -allowProvisioningUpdates \
  DEVELOPMENT_TEAM="$IOS_DEVELOPMENT_TEAM" PRODUCT_BUNDLE_IDENTIFIER="$IOS_BUNDLE_ID" \
  CODE_SIGN_STYLE=Automatic build
```

Get the UDID with:

```bash
xcrun devicectl list devices
```

A state of `connected` is ready. `connected (no DDI)` means Developer Mode is still off.

`DEVICE_UDID` is the 25-character identifier in the middle column, not the hostname.

## 5. Install and launch

```bash
APP=$(find ~/Library/Developer/Xcode/DerivedData/GPSReminder-*/Build/Products/Release-iphoneos \
  -maxdepth 1 -name "*.app" | head -1)

xcrun devicectl device install app --device <DEVICE_UDID> "$APP"
xcrun devicectl device process launch --device <DEVICE_UDID> "$IOS_BUNDLE_ID"
```

If the launch fails with a Security error, step 1.3 has not been done yet.

Device logs:

```bash
xcrun devicectl device console --device <DEVICE_UDID>
```

## 6. Bundle identifier and team are command-line overrides

The bundle ID comes from `.ios-device.env` (`com.gpsreminder.dev`). One thing to watch: an earlier
test install used `com.gpsreminder`. iOS treats the two as separate apps, so switching between them
leaves two PinPing icons on the home screen. Pick one and stick to it, or delete the other.

The Xcode project still carries the React Native template values:

- `PRODUCT_BUNDLE_IDENTIFIER = org.reactjs.native.example.$(PRODUCT_NAME:rfc1034identifier)`
- no `DEVELOPMENT_TEAM`

That is why the build command above passes both. Pressing **Run** in Xcode will fail until they are set
in the project:

Xcode → `GPSReminder` target → **Signing & Capabilities** → tick *Automatically manage signing* →
pick the team → set the bundle identifier to the same value as `IOS_BUNDLE_ID`.

Doing that in `project.pbxproj` is a one-line change per configuration and makes the GUI work; it has
not been done yet because the command-line override was enough for a test install.

## 7. Known limitations on iOS

These are recorded in `tracking/KNOWN_ISSUES.md`. They are not setup mistakes.

| Issue | Effect |
|---|---|
| `K-018` | iOS has no persisted geofence transition queue. Android writes `ENTER`/`EXIT`/`DWELL` to disk and drains on next start; iOS only emits to JS. If the system wakes the app and the bridge is not ready, that arrival is lost. **Expect missed notifications with the app closed.** |
| `K-021` | iOS behaviour has never been verified against the acceptance matrix. Treat Android as the verified platform and do not claim iOS features. |
| Free provisioning | A build signed with a free Apple ID stops launching after **7 days**. Re-run the build to renew. TestFlight and year-long builds need the paid Developer Program. |

## 8. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `deploy-android.sh` says no device attached | it only drives `adb`, which never sees an iPhone | use `./deploy-ios.sh` for the phone |
| `connected (no DDI)` | Developer Mode off | step 1.1 |
| `sandbox is not in sync with the Podfile.lock` | pods stale | `cd ios && pod install` |
| `deployment target ... below 15.0` | a pod declares iOS 13 | the `post_install` hook in `ios/Podfile` handles it; re-run `pod install` |
| install succeeds, launch fails with `not been explicitly trusted` | certificate untrusted | step 1.3 |
| build fails on signing | no team or taken bundle ID | step 6 |
