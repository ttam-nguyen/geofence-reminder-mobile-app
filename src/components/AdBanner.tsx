// AdBanner — the top-of-screen banner slot on Home.
//
// Renders nothing until the SDK has initialised, and nothing if the ad fails, so an ad problem can
// never push the app's own content around or leave a blank strip.

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";
import { BannerAd, BannerAdSize, TestIds } from "react-native-google-mobile-ads";
import { HOME_MAP_BANNER_UNIT_ID, USE_TEST_ADS, initialiseAds } from "../services/adService";
import {
  getEntitlement,
  getEntitlementVersion,
  loadEntitlement,
  subscribeEntitlement,
} from "../stores/entitlementStore";
import { log } from "../services/logger";

interface AdBannerProps {
  /** Override the default unit. Leave unset for the Home banner. */
  unitId?: string;
  /**
   * Hold an empty slot when no ad is served, so the content below does not jump when a later load
   * succeeds. On by default because Home scrolls.
   */
  reserveOnFailure?: boolean;
}

/** Tallest an anchored adaptive banner gets at 360dp width; used only to reserve space. */
const RESERVED_HEIGHT = 60;

export function AdBanner({ unitId = HOME_MAP_BANNER_UNIT_ID, reserveOnFailure = true }: AdBannerProps) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  // Buying the unlock must remove the banner without a relaunch, and the store version is what makes
  // that reactive.
  useSyncExternalStore(subscribeEntitlement, getEntitlementVersion);
  const pro = getEntitlement().pro;

  useEffect(() => {
    void loadEntitlement();
  }, []);

  useEffect(() => {
    let cancelled = false;
    initialiseAds().then(() => {
      if (!cancelled) {
        setReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Owners see no ad and no reserved gap.
  if (pro || !ready) {
    return null;
  }

  if (failed) {
    return reserveOnFailure ? <View style={styles.reserved} /> : null;
  }

  return (
    <BannerAd
      unitId={USE_TEST_ADS ? TestIds.ADAPTIVE_BANNER : unitId}
      size={BannerAdSize.LARGE_ANCHORED_ADAPTIVE_BANNER}
      onAdFailedToLoad={error => {
        log.warn("ads", "Banner failed to load", { code: error.code, message: error.message });
        setFailed(true);
      }}
    />
  );
}

const styles = StyleSheet.create({
  reserved: {
    height: RESERVED_HEIGHT,
  },
});
