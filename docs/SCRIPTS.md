# Scripts

Every helper in this repo, what it targets, and when to use it.

| Script | Platform | Job |
|---|---|---|
| `./deploy-android.sh` | Android | Build a release APK and install it, keeping app data |
| `./deploy-ios.sh` | iOS | Build a Release app for a physical iPhone, install, launch |
| `./deploy-release.sh` | both | Dispatcher kept for older commands; forwards to the two above |
| `scripts/pull-diagnostics.sh` | Android | Copy the SQLite database and permission state off the phone |

## `./deploy-android.sh [--diagnostics] [--device SERIAL]`

Bundles JS, runs `gradlew app:assembleRelease`, installs with `adb install -r`.

- **`--diagnostics`** — makes the release APK debuggable, so `scripts/pull-diagnostics.sh` can read
  the database with `adb run-as`. Leave it off for normal builds: Android then refuses `run-as`, which
  is what you want for anything shipped.
- **`--device SERIAL`** — needed when more than one device is attached; otherwise the install step
  stops on purpose rather than guessing which phone to overwrite. Get serials from `adb devices`.

Exit codes are meaningful: a transport failure exits non-zero **without** uninstalling anything. Only
a genuine signature or version mismatch triggers the uninstall-and-reinstall fallback, and it prints a
warning first because that drops the app database.

## `./deploy-ios.sh [--device UDID]`

Resolves the attached iPhone, runs `pod install` when `package.json` or `Podfile` is newer than
`Podfile.lock`, builds Release with `xcodebuild`, installs and launches with `devicectl`.

Needs `.ios-device.env` in the project root, which is git-ignored:

```
IOS_DEVELOPMENT_TEAM=XXXXXXXXXX
IOS_BUNDLE_ID=com.gpsreminder.dev
```

Two launch refusals are reported differently, because they need different fixes:

- **`your iPhone is locked`** — unlock it and open the app.
- **`iOS refused to launch it`** — the developer certificate is not trusted; Settings → General →
  VPN & Device Management → Developer App → Trust.

Full phone setup is in `docs/IOS_DEVICE_INSTALL.md`.

## `./deploy-release.sh`

Older single entry point. It decides which script to run:

```bash
./deploy-release.sh              # -> deploy-android.sh
./deploy-release.sh --ios        # -> deploy-ios.sh
./deploy-release.sh --diagnostics  # -> deploy-android.sh --diagnostics
./deploy-release.sh --ios --device <UDID>   # -> deploy-ios.sh --device <UDID>
```

Everything after the mode flag is passed through, so options behave exactly as in the underlying
script. `./deploy-release.sh --help` lists the modes.

## `scripts/pull-diagnostics.sh [package] [output-dir]`

Android only. Copies `gps-reminder.db` (the reminders and the diagnostics log) and the permission
state to a local directory, for field debugging.

Requires a **debuggable** build — `adb exec-out run-as` does not work on a normal release APK. Build
one with `./deploy-android.sh --diagnostics` first.

## Which to run

| You want to… | Run |
|---|---|
| Test the Android app on your phone | `./deploy-android.sh` |
| Read the database after a field test | `./deploy-android.sh --diagnostics` then `scripts/pull-diagnostics.sh` |
| Test the iOS app on your iPhone | `./deploy-ios.sh` |
| Ship to Play | the Gradle bundle path in `docs/STORE_PUBLISHING_KIT.md` §4 |
