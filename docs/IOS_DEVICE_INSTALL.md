# Install PinPing on a physical iPhone

`./deploy-ios-device.sh` builds, signs, installs, and launches the app on an iPhone over USB.
The Android equivalent is `deploy-release.sh`.

The script uses **automatic signing** with your own Apple ID, so you do not need a paid developer
account to try the app. A free Apple ID works; the signature then expires after 7 days and the
script must be run again.

**Before you start, know what iOS can and cannot do in this build.** Android is the verified
platform. On iOS:

- Background geofencing is unverified (`K-018`): `Info.plist` has no `UIBackgroundModes` entry and
  `GeofencingManager` does not persist transitions yet. Expect arrival detection only while the app
  is in the foreground.
- `K-014` (the Xcode Swift toolchain failure that blocked iOS builds) no longer reproduces on
  Xcode 27.2: `xcodebuild -sdk iphonesimulator` and a Release device-SDK build pass after `pod install`. A device build
  is still unverified because it needs a signing team and Developer Mode on the phone.
- `K-021`: no iOS acceptance claim is made until a device run is recorded.

## What you need

| Item | Notes |
|---|---|
| Mac with Xcode 15+ | Xcode 27.2 is installed on this machine |
| iPhone on iOS 16+ | Developer Mode is required from iOS 16 |
| USB cable | A data cable; some charge-only cables never show the device |
| Apple ID | Free is enough; a paid Developer Program account removes the 7-day limit |
| `node_modules` | Run `npm install` if missing |

## One-time setup

Do these in order. The script checks each one and prints the same instructions if something is
missing, so you can also just run `./deploy-ios-device.sh --check` and follow its output.

### 1. Connect and trust the phone

1. Plug the iPhone into the Mac with the USB cable.
2. Unlock the phone and tap **Trust** on *Trust This Computer?*.
3. Confirm the device is visible:

```bash
xcrun devicectl list devices
```

You want a line like `iPhone  available (paired)`.

### 2. Turn on Developer Mode on the iPhone

iOS 16+ refuses to install development-signed apps until Developer Mode is on.

1. On the iPhone: **Settings → Privacy & Security → Developer Mode**.
2. Turn the switch on, tap **Restart**, wait for the reboot, then unlock the phone.
3. Tap **Turn On** in the confirmation alert and enter the passcode.

If the Developer Mode row is not there, connect the phone to the Mac and open Xcode once (or run
the script once); the row appears after the phone has been seen by Xcode.

Check it from the Mac:

```bash
xcrun devicectl device info details --device <udid> | grep developerModeStatus
```

`developerModeStatus: enabled` means you are done.

### 3. Add your Apple ID and a signing certificate in Xcode

1. Open **Xcode → Settings (⌘,) → Accounts**.
2. Click **+**, choose **Apple ID**, and sign in.
3. Select the account, click **Manage Certificates…**, then **+ → Apple Development**.

Alternatively, skip step 3: the first build with `-allowProvisioningUpdates` creates the
certificate for you, provided the account is listed in Xcode.

Check from the Mac:

```bash
security find-identity -v -p codesigning
```

You need at least one `Apple Development: you@example.com (XXXXXXXXXX)` line.

### 4. Pick a team and a bundle id

Find the team id in **Xcode → Settings → Accounts**: select the Apple ID and read **Team ID**
(10 uppercase characters).

Store it once in a git-ignored file at the repository root:

```bash
cat > .ios-device.env <<'EOF'
IOS_DEVELOPMENT_TEAM=ABCDE12345
IOS_BUNDLE_ID=com.gpsreminder.dev
EOF
```

- `IOS_DEVELOPMENT_TEAM`: required, 10 characters.
- `IOS_BUNDLE_ID`: optional. The default `com.gpsreminder.dev` is deliberately different from the
  production `com.gpsreminder` so a free-account install never collides with a store build. Change
  it to anything you own, e.g. `com.yourname.pinping`.

You can also pass `--team` and `--bundle-id` per run instead of using the file.

Optionally, verify the same values in Xcode: open `ios/GPSReminder.xcworkspace`, select the
**GPSReminder** target → **Signing & Capabilities**, tick **Automatically manage signing**, and
choose your team. The script overrides the bundle id and team on the command line, so the checked-in
project does not need to change.

### 5. Check everything

```bash
./deploy-ios-device.sh --check
```

Any line marked `BLOCKED` names the exact setting to change.

## Install

```bash
./deploy-ios-device.sh
```

What it does:

1. Verifies the toolchain and generates `ios/Pods` with `pod install` if it is incomplete.
2. Finds the connected iPhone (or uses `--device`), checks it is paired and has Developer Mode on.
3. Builds the **Release** configuration, which embeds the JavaScript bundle.
4. Signs with your team through automatic signing and registers the phone with the team.
5. Installs and launches the app.
6. Prints the trust instructions below.

Build output goes to `ios/build/DeviceDerivedData/xcodebuild-Release.log`.

### Trust the developer app on first launch

The first launch of an app signed by your Apple ID is blocked until you approve it:

1. On the iPhone: **Settings → General → VPN & Device Management**.
2. Tap your Apple ID under **Developer App**.
3. Tap **Trust "<your Apple ID>"** and confirm.
4. Open PinPing again.

You only do this once per Apple ID per device.

## Live reload instead of a bundled build

```bash
./deploy-ios-device.sh --debug
```

This builds the Debug configuration and starts Metro on port 8081 if it is not already running
(log: `/tmp/pinping-metro.log`). The phone and the Mac must be on the same Wi-Fi network. If the app
shows a red screen about the bundler, shake the phone (or press ⌘D in the Dev Menu) and set
**Dev Settings → Debug server host & port for device** to `<mac-ip>:8081`.

Release builds need no cable, no Metro, and no Wi-Fi after install.

## Commands

```bash
./deploy-ios-device.sh                      # Release, auto-pick the only iPhone
./deploy-ios-device.sh --check              # audit setup, build nothing
./deploy-ios-device.sh --debug              # Debug + Metro
./deploy-ios-device.sh --device "iPhone"    # choose between several phones
./deploy-ios-device.sh --team ABCDE12345    # override the team for one run
./deploy-ios-device.sh --bundle-id com.me.pinping
```

Environment variables, also read from `.ios-device.env`:

| Variable | Meaning |
|---|---|
| `IOS_DEVELOPMENT_TEAM` | Apple team id (10 characters) |
| `IOS_BUNDLE_ID` | bundle id, default `com.gpsreminder.dev` |
| `IOS_DEVICE` | device name or udid, when several are attached |

## Free vs paid Apple ID

| | Free Apple ID | Paid Developer Program |
|---|---|---|
| Install on your own devices | Yes | Yes |
| Signature lifetime | **7 days** | 1 year |
| Apps per device | 3 | No practical limit |
| Push Notifications, App Groups, iCloud, In-App Purchase | Not available | Available |
| Device limit | 3 devices per year | 100 devices per year |

Paying is only needed for the App Store, TestFlight, or an entitlement the app does not use yet.
The app does not use push notifications; arrivals are posted locally.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `no paired iPhone found` | Unlock the phone, reconnect the USB cable, tap Trust. Try another cable/port. |
| Script says `Developer Mode is off` | Follow step 2 above; the phone must restart. |
| `Unable to retrieve complete information … Developer Mode is disabled` | Same cause; installs cannot proceed until it is on. |
| `No profiles for 'com.gpsreminder.dev' were found` | The Apple ID is not signed in under Xcode → Settings → Accounts, or the team id is wrong. |
| `No signing certificate "iOS Development" found` | Add the certificate in Xcode → Settings → Accounts → Manage Certificates. |
| `Untrusted Developer` on launch | Trust the app in Settings → General → VPN & Device Management. |
| App icon opens then closes immediately | Signature expired (7 days on a free account). Re-run the script. |
| `Unable to install … locked` | Unlock the phone and re-run. |
| `The operation couldn’t be completed. Application identifier … is not available` | A different app with the same bundle id is installed from another team. Delete it from the phone (this deletes its data). |
| `ios/Pods` errors, `Pods.xcodeproj cannot be opened` | `cd ios && pod install`, or just re-run the script. |
| `The iOS deployment target 'IPHONEOS_DEPLOYMENT_TARGET' is set to 13.0` | Xcode 27 rejects anything below iOS 15. The Podfile now raises every pod to 15.1 in `post_install`; run `cd ios && pod install` once. |
| `xcodebuild: error: license` | `sudo xcodebuild -license accept`, then open Xcode once. |
| `More than one iPhone is connected` | Pass `--device "<name>"`; the script lists the candidates. |
| Debug build shows a red bundler screen | Metro must run and be reachable: same Wi-Fi, then set the debug server host in the Dev Menu. |

## Data and re-installs

- Re-running the script with the same bundle id and the same signing team **updates the app in
  place**; reminders and settings are preserved.
- Deleting the app from the phone removes its local SQLite database. There is no cloud backup.
- Changing the bundle id or the signing team makes iOS treat it as a different app; the old data
  stays behind with the old app.
- Free-account signatures expire weekly. The app keeps its data after re-signing.
