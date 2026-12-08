// AdMob identifiers and one-time SDK initialisation.
//
// The Android App ID lives in app.json under the "react-native-google-mobile-ads" key; the native
// SDK reads it at build time and crashes on startup if it is missing or malformed.
// Ad unit IDs are the runtime identifiers for the individual ad placements.

import mobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  AdEventType,
  MaxAdContentRating,
  RewardedAd,
  RewardedAdEventType,
  TestIds,
} from "react-native-google-mobile-ads";
import { log } from "./logger";

/** Banner shown at the top of Home and Map. */
export const HOME_MAP_BANNER_UNIT_ID = "ca-app-pub-9921428498185996/4368822431";

/**
 * Rewarded video shown from Settings ("Support PinPing").
 */
export const REWARDED_UNIT_ID = "ca-app-pub-9921428498185996/4010998707";

/**
 * Real ads are served from this build onwards. Serving to your own device is a policy violation that
 * can suspend the AdMob account, so the owner's phone is allow-listed below. Emulators and
 * simulators are treated as test devices by the SDK automatically and need no entry.
 */
export const USE_TEST_ADS = false;

/**
 * Device hashes that always receive test ads, even in a production build.
 * The hash is printed by the SDK on each run as
 * `Use RequestConfiguration.Builder().setTestDeviceIds(Arrays.asList("<HASH>"))`.
 */
export const TEST_DEVICE_IDENTIFIERS = [
  // Nothing Phone 3a Pro (A059P) — owner's field-test device, upload-key signature.
  // The hash is derived from the device *and* the signing certificate, so it changed when the app
  // moved from the debug keystore to the upload keystore. Every new signing key needs the new hash
  // here, or the owner's own device starts collecting real impressions.
  "899142AC67BF9185DB8640A670122A68",
  // The same phone under the old debug signature, kept so a debug-signed field build stays exempt.
  "AAB5BEEE299EBEDC165F999EB261C1A6",
];

let initialised = false;
let initPromise: Promise<void> | null = null;

/**
 * Initialise the Google Mobile Ads SDK once per process.
 *
 * Safe to call from every screen's focus effect: the first call does the work, later calls return
 * the same promise. Failures are logged and swallowed so a missing Play Services install cannot
 * stop the reminder feature from working.
 */
export function initialiseAds(): Promise<void> {
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    // 1. Local settings. No network, so this cannot fail for connectivity reasons.
    try {
      await mobileAds().setRequestConfiguration({
        // No alcohol, gambling, or dating ads: the app is a general-purpose utility.
        maxAdContentRating: MaxAdContentRating.G,
        // The app is not directed at children, so do not tag the traffic as child-directed.
        tagForChildDirectedTreatment: false,
        tagForUnderAgeOfConsent: false,
        // Keep the owner's devices on test ads once real serving is on.
        testDeviceIdentifiers: TEST_DEVICE_IDENTIFIERS,
      });
    } catch (error) {
      log.warn("ads", "Ad request configuration rejected", { error: String(error) });
    }

    // 2. Consent, best effort. This talks to Google's consent server; a device that is offline, or
    // has no UMP configuration, must not stop the SDK from initialising.
    try {
      await AdsConsent.requestInfoUpdate();
    } catch (error) {
      log.info("ads", "Consent info update unavailable", { error: String(error) });
    }

    // 3. The SDK itself. Without this the banner reports internal-error on every request.
    try {
      await mobileAds().initialize();
      initialised = true;
      log.info("ads", "Mobile Ads SDK initialised", {
        testMode: USE_TEST_ADS,
        banner: USE_TEST_ADS ? TestIds.ADAPTIVE_BANNER : HOME_MAP_BANNER_UNIT_ID,
        rewarded: USE_TEST_ADS ? TestIds.REWARDED : REWARDED_UNIT_ID,
      });
    } catch (error) {
      log.warn("ads", "Mobile Ads SDK initialisation failed", { error: String(error) });
      // Allow a later attempt: a transient Play Services failure should not be permanent.
      initPromise = null;
    }
  })();

  return initPromise;
}

export function isAdsInitialised(): boolean {
  return initialised;
}

/**
 * Re-open Google's privacy options form so a user can change or withdraw ad consent.
 *
 * Only meaningful where GDPR applies (EEA, UK, Switzerland); elsewhere the UMP has no form and the
 * native call rejects. Returns a friendly reason instead of throwing, because the caller renders a
 * message either way.
 */
export async function showAdPrivacyOptions(): Promise<{ shown: boolean; reason?: string }> {
  await initialiseAds();

  try {
    const info = await AdsConsent.getConsentInfo();
    const required =
      info.privacyOptionsRequirementStatus !==
      AdsConsentPrivacyOptionsRequirementStatus.NOT_REQUIRED;
    if (!required) {
      return { shown: false, reason: "not-required" };
    }
    await AdsConsent.showPrivacyOptionsForm();
    log.info("ads", "Ad privacy options form shown");
    return { shown: true };
  } catch (error) {
    log.warn("ads", "Ad privacy options form unavailable", { error: String(error) });
    return { shown: false, reason: "unavailable" };
  }
}

export interface RewardedResult {
  /** True when the video played to the end and the user earned the reward. */
  earned: boolean;
  /** Human-readable reason when `earned` is false. */
  reason?: string;
}

/**
 * Load and show one rewarded video, then resolve.
 *
 * Resolves rather than rejects for every outcome so the caller can show one message and move on: a
 * user who closes the video early, an offline device and an unfilled request all end the same way
 * from the UI's point of view.
 */
export async function showRewardedAd(): Promise<RewardedResult> {
  await initialiseAds();

  const unitId = USE_TEST_ADS ? TestIds.REWARDED : REWARDED_UNIT_ID;
  // Logged on every request: a "Test Ad" creative is otherwise indistinguishable from a real one that
  // happens to be a demo, and the unit ID is the only way to tell which path produced it.
  log.info("ads", "Requesting rewarded video", { unitId, testMode: USE_TEST_ADS });
  const rewarded = RewardedAd.createForAdRequest(unitId, {
    requestNonPersonalizedAdsOnly: false,
  });

  return new Promise<RewardedResult>(resolve => {
    const unsubscribe: Array<() => void> = [];
    let settled = false;

    const finish = (result: RewardedResult) => {
      if (settled) {
        return;
      }
      settled = true;
      unsubscribe.forEach(fn => fn());
      resolve(result);
    };

    unsubscribe.push(
      rewarded.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
        log.info("ads", "Rewarded video completed");
        finish({ earned: true });
      }),
    );

    unsubscribe.push(
      rewarded.addAdEventListener(AdEventType.CLOSED, () => {
        // No reward event means the user skipped before the end.
        log.info("ads", "Rewarded video closed without reward");
        finish({ earned: false, reason: "closed-early" });
      }),
    );

    unsubscribe.push(
      rewarded.addAdEventListener(AdEventType.ERROR, error => {
        log.warn("ads", "Rewarded video failed to load", {
          code: error.code,
          message: error.message,
        });
        finish({ earned: false, reason: "unavailable" });
      }),
    );

    unsubscribe.push(
      rewarded.addAdEventListener(RewardedAdEventType.LOADED, () => {
        rewarded.show().catch(error => {
          log.warn("ads", "Rewarded video failed to present", { error: String(error) });
          finish({ earned: false, reason: "unavailable" });
        });
      }),
    );

    rewarded.load();
  });
}
