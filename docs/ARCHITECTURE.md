# Architecture

How PinPing is put together, and why. Written 2026-12-07 against app version 1.8.0. Read
`AGENT_START_HERE.md` first for the current task and ground rules; this file explains the machine.

Android only. iOS cannot be built on this machine (`K-014`) and has no persisted transition queue
(`K-018`).

---

## 1. The one-paragraph version

A reminder is a point plus a 200 m radius. Android's geofencing API watches that circle and writes
`ENTER` / `EXIT` / `DWELL` transitions into a native queue. JavaScript drains the queue, runs each
transition through a state machine, and posts a local notification when the machine reaches
`TRIGGERED`. Everything is stored on the phone: SQLite for reminders and the diagnostics log,
AsyncStorage for settings and saved places. No account, no server, no analytics.

---

## 2. Layers

```
screens/          what the user sees; no geofence or SQL logic
components/       presentational, reusable; take props, call callbacks
hooks/            cross-screen React concerns (permissions, background guard, map cache)
stores/           the app's write API; owns persistence side effects
services/         platform integrations (geofencing, notifications, ads, logging)
models/           pure logic: state machine, event processing, distance, persistence
native/           the Kotlin bridge for geofence registration
types/            shared types
```

The rule that keeps this workable: **a screen never talks to the SQLite adapter or to the native
module directly.** It calls a store or a service. That is why the reminder lifecycle logic can be
unit tested without rendering anything.

---

## 3. The reminder lifecycle

`src/models/stateMachine.ts` is the single source of truth for allowed status changes.
`src/types/Reminder.ts` defines the statuses.

| Status | Meaning |
|---|---|
| `DRAFT` | Created but not registered with Android yet |
| `WAITING_FOR_EXIT` | The phone is already inside the circle, so nothing fires until it leaves |
| `ARMED` | Registered and watching; the normal resting state |
| `ARRIVAL_PENDING` | Entered the circle; dwell timer running |
| `TRIGGERED` | Alert delivered. **Terminal.** |
| `PAUSED` | Registered but suppressed by the user |
| `CANCELLED` / `DELETED` | Out of the way; `DELETED` is a legacy alias of `CANCELLED` |

`COMPLETED` no longer exists. It was folded into `TRIGGERED` on 2026-12-07 so there is exactly one
terminal state. `sqliteAdapter` maps any legacy `COMPLETED` row to `TRIGGERED` on read, which keeps
an upgraded install from rendering a status the app does not know.

`TRIGGERED` has an empty transition set: a triggered reminder is finished work, and re-arming it
means creating a new reminder.

**Why the JS layer validates arrivals at all.** Native `DWELL` is the primary signal and works with
the app closed, but it can fire for a fast pass-through. `src/models/eventProcessor.ts` plus
`src/models/arrivalConfig.ts` add the foreground speed check. `docs/DECISIONS.md` records the
reasoning; do not swap the order without reading it.

---

## 4. Data flow of one arrival

1. **Registration.** `stores/reminderStore.save()` calls
   `services/geofencingService.registerReminderGeofence()`, which posts to
   `native/GeofencingModule.ts` → Kotlin → `GeofencingClient.addGeofences()` with
   `ENTER | EXIT | DWELL` and a 120 s loitering delay.
2. **Native transition.** Android fires the transition. The Kotlin receiver persists it to a
   transition store (survives process death, this is `K-018`'s Android answer) and posts an intent.
3. **Drain.** On app start, on resume, and on the receiver's signal, JS drains the queue through
   `GeofencingModule`, so no transition is lost if the app was killed.
4. **Decision.** Each transition goes through `processGeofenceEvent()`, which asks the state machine
   whether the move is legal and returns the new status.
5. **Persist and notify.** `reminderStore` writes the new status; `services/notificationService.ts`
   posts one notification per reminder, gated on status so `WAITING_FOR_EXIT` can never alert.

`services/stationaryService.ts` and `models/initialStatus.ts` handle the two edge cases that produce
most of the complexity: "the phone is already there when the reminder is created" and "the phone
stopped moving long enough for the dwell timer to matter".

---

## 5. Persistence

| Store | Backing | Contents | Why |
|---|---|---|---|
| `stores/reminderStore.ts` | SQLite via `models/sqliteAdapter.ts` (`@op-engineering/op-sqlite`) | Reminders | Needs indexed queries and transactional status writes |
| `models/logRepository.ts` | Same database, `app_logs` table | Diagnostics events | Bounded, exportable, survives restarts |
| `stores/settingsStore.ts` | AsyncStorage (JSON) | Toggles, onboarding-seen | Small, read once at startup |
| `stores/placeStore.ts` | AsyncStorage (JSON) | Saved places and nicknames | A few dozen rows; one key read is simpler than a table |

`models/repository.ts` wraps a generic store interface, so `models/__tests__/repository.test.ts` runs
the lifecycle rules against an in-memory store with no native modules.

Schema changes go through `models/sqliteAdapter.ts` migrations. `models/__tests__/schemaMigration.test.ts`
asserts the column list, so adding a column without a migration fails a test rather than a device.

---

## 6. Screens and navigation

`src/navigation/AppNavigator.tsx` is a bottom tab navigator (Home, Map, Settings) with a root stack
for Detail, CreateReminder and Onboarding.

| Screen | Job |
|---|---|
| `HomeScreen` | Sorted list. Order is `WAITING_FOR_EXIT → ARMED → ARRIVAL_PENDING → TRIGGERED`, then distance, then title. `compareReminders` is exported and unit tested without rendering. |
| `MapScreen` | Full-bleed map plus a draggable bottom sheet. The sheet shows reminders or saved places. |
| `CreateReminderScreen` | One merged location block: map pin, "Use my location", address search, saved places. Also the edit screen. |
| `ReminderDetailScreen` | Read-only summary with Edit and Delete. |
| `SettingsScreen` | Notifications, Help, Support (ads), Permissions, Privacy, Diagnostics, About. |
| `PrivacySecurityScreen` | The in-app privacy and data page: what is stored, policy links, ad consent, and four deletion paths. Reached from Settings → Privacy & security. |

**Map screen interaction, which is easy to get wrong.** The first tap on a card pans the camera; the
second tap opens Detail, with no time limit. `lastTapRef` holds the id only. Do not reintroduce a
300 ms window: it made the screen feel broken.

**Map screen geometry.** The sheet is resized by dragging its handle. The card at the focus line
(`FOCUS_LINE_RATIO`, a quarter down the list) is fully opaque; neighbours fade to `MIN_ROW_OPACITY`.
Snap offsets are derived from **measured** row layouts. An earlier version derived them from the
sheet height, which squashed rows to about 42 dp and made cards overlap. The list viewport height is
measured, not computed, for the same reason.

**Camera offset.** `react-native-maps` has no `setMapPadding()` and `mapPadding` is Android only, so
`toCenterOffset()` shifts the requested latitude south by the fraction of the map the sheet covers.

---

## 7. Ads

`src/services/adService.ts` owns every identifier and one-time SDK initialisation.
`src/components/AdBanner.tsx` is the only banner. Google AdMob through
`react-native-google-mobile-ads` 17.4.0 (Google Mobile Ads Android SDK 25.5.0, pulled transitively —
never add `play-services-ads` to `app/build.gradle` by hand).

- **Banner:** Home only, in the layout flow at the very top. The Map screen carries no ad: it covered
  the map, which is the reason the user opened that tab.
- **Rewarded video:** Settings → Support PinPing → "Watch a video". No reward is granted yet; the row
  exists so a willing user can support the app. `showRewardedAd()` resolves for every outcome
  (earned, closed early, unavailable) so the caller shows one message.
- **Test mode:** `USE_TEST_ADS = false` in shipping builds. Real units serve, and
  `TEST_DEVICE_IDENTIFIERS` keeps the owner's devices on test ads instead. That hash is bound to the
  signing certificate, so it changes with the keystore — check logcat for
  `setTestDeviceIds(Arrays.asList("<HASH>"))` after any signing change.
- **Initialisation order matters.** `setRequestConfiguration` → consent (best effort, may fail
  offline) → `mobileAds().initialize()`. The consent call used to sit in front unguarded, so a failed
  consent request prevented initialisation and every banner reported `internal-error`.

Identifiers and the `app-ads.txt` requirement are in `docs/STORE_PUBLISHING_KIT.md` §5a.

**In-app privacy page.** `src/screens/PrivacySecurityScreen.tsx` is not decoration: both stores expect a
reachable privacy policy, Google expects an ad-consent escape hatch for EEA users, and a reminder app
that stores someone's home address has to make deletion one tap away. It is wired to real code —
`store.deleteById` (which also unregisters the geofence), `placeStore.removePlace`, `logger.clearLogs`,
`notificationService.cancelAllNotifications`, and `showAdPrivacyOptions` in `adService`. URLs live in
`src/config/legal.ts`; `isPlaceholderUrl` stops a half-published build opening a dead page.

---

## 8. Diagnostics

`src/services/logger.ts` writes to console **and** to the `app_logs` table. Tags in use: `app`,
`geofence`, `reconcile`, `notifications`, `places`, `ads`, `db`.

- Console: visible in `adb logcat` as `ReactNativeJS`.
- On device: Settings → Diagnostics → Export.
- Over USB: `./scripts/pull-diagnostics.sh` dumps permission state, the event trail and the reminders
  table.

The log is the source of truth for what the geofence code actually did. Do not claim behaviour that
is not in it.

---

## 9. Build pipeline

`./deploy-release.sh` bundles JS, assembles a release APK, installs it over the current app and
verifies the version stamp.

- `--diagnostics` makes the release APK debuggable so `adb run-as` can read the database.
- `--upload` refuses to run unless the four `PINPING_UPLOAD_*` properties exist in
  `~/.gradle/gradle.properties`; before that it would silently produce a Play-rejected bundle signed
  with the debug key.
- `versionName` and `versionCode` are derived from `src/config/version.ts`, so the About screen, the
  installer and the store listing cannot disagree.

Baseline before claiming done: `npx tsc --noEmit` clean and `npx jest` (18 suites, 237 tests).

---

## 10. Testing

| Level | Where | Covers |
|---|---|---|
| Pure logic | `src/models/__tests__/` | State machine, event processing, distance, repository lifecycle, schema, migration |
| Screen logic | `src/screens/__tests__/` | Sorting, filters |
| Services | `src/services/*.test.ts` | Notification scheduling |
| App smoke | `__tests__/App.test.tsx` | Root render |

`jest.config.js` maps native modules to `__mocks__/`. Any new native dependency needs a mock, or the
whole suite fails on a parse error rather than on an assertion.

---

## 11. Where to look first

| Question | File |
|---|---|
| Why did this reminder alert, or not? | `docs/ARRIVAL_DETECTION_AND_GEOFENCING.md`, then the diagnostics log |
| Can this status become that one? | `src/models/stateMachine.ts` |
| What is stored, and where? | `src/models/sqliteAdapter.ts`, `src/stores/*` |
| Why is the map sheet laid out like that? | comments in `src/screens/MapScreen.tsx` |
| What is left before publishing? | `docs/STORE_PUBLISHING_KIT.md` §11 |
| What is broken or unverified? | `tracking/KNOWN_ISSUES.md`, `tracking/ACCEPTANCE_MATRIX.md` |
