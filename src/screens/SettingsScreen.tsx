// Settings screen — full settings with notifications, permissions, privacy, and about sections.

import React, { useState, useCallback, useEffect, useSyncExternalStore } from "react";
import { View, Text, StyleSheet, ScrollView, PermissionsAndroid, Platform, Share, Alert, Linking } from "react-native";
import { SafeAreaView as SafeArea } from "react-native-safe-area-context";
import { Colors, Spacing, Typography, BorderRadius, PlatformConstants } from "../theme";
import { PressableArea } from "../components/PressableArea";
import {
  getSettings,
  subscribe,
  setNotificationsEnabled,
  setNotificationSoundEnabled,
  setNotificationVibrationEnabled,
} from "../stores/settingsStore";
import { notificationService, AuthorizationStatus } from "../services/notificationService";
import { DeveloperGeofenceControls, isDeveloperMode } from "../components/DeveloperGeofenceControls";
import { APP_VERSION } from "../config/version";
import { clearLogs, exportLogs, log } from "../services/logger";
import { requestBackgroundLocationPermission } from "../services/geofencingService";
import { showRewardedAd } from "../services/adService";
import {
  FALLBACK_PRICE_LABEL,
  fetchProProduct,
  purchaseProUnlock,
  restoreProUnlock,
  type ProProductInfo,
} from "../services/billingService";
import {
  getEntitlement,
  getEntitlementVersion,
  loadEntitlement,
  setPro,
  subscribeEntitlement,
} from "../stores/entitlementStore";
import { PRIVACY_POLICY_URL } from "../config/legal";
import { openAppSettings } from "../utils/appSettings";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/AppNavigator";

type SwitchProps = {
  enabled: boolean;
  onToggle: () => void;
};

function Switch({ enabled, onToggle }: SwitchProps) {
  return (
    <PressableArea
      accessibilityRole="switch"
      accessibilityState={{ selected: enabled }}
      accessibilityLabel={enabled ? "Enabled" : "Disabled"}
      onPress={onToggle}
      style={[styles.switchTrack, enabled && styles.switchTrackOn]}
    >
      <View style={[styles.switchThumb, enabled && styles.switchThumbOn]} />
    </PressableArea>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Text style={Typography.bodySmall}>{children}</Text>;
}

function SettingRow({ label, enabled, onToggle }: { label: string; enabled: boolean; onToggle: () => void }) {
  return (
    <View style={styles.toggleRow}>
      <Text style={Typography.body}>{label}</Text>
      <Switch enabled={enabled} onToggle={onToggle} />
    </View>
  );
}

function SectionDivider() {
  return <View style={styles.sectionDivider} />;
}

export function SettingsScreen() {
  const [settings, setSettings] = useState(getSettings());
  const [notificationStatus, setNotificationStatus] = useState<AuthorizationStatus>("unspecified");
  const [loading, setLoading] = useState(false);
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false);
  const [backgroundLocationGranted, setBackgroundLocationGranted] = useState<boolean | null>(null);
  const [supportVideoBusy, setSupportVideoBusy] = useState(false);
  const [proBusy, setProBusy] = useState(false);
  const [proProduct, setProProduct] = useState<ProProductInfo | null>(null);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  React.useEffect(() => {
    const unsub = subscribe(() => setSettings(getSettings()));
    return unsub;
  }, []);

  // Check notification permission status on mount and when settings change.
  const refreshPermissionStatus = useCallback(async () => {
    const status = await notificationService.checkPermission();
    setNotificationStatus(status);
  }, []);

  useEffect(() => {
    refreshPermissionStatus();
  }, [refreshPermissionStatus]);

  const openSystemSettings = useCallback(async () => {
    // iOS: jumps to the location permission list; Android: the app's details page.
    await openAppSettings('settings:location');
  }, []);

  const refreshBackgroundLocation = useCallback(async () => {
    if (Platform.OS !== "android") {
      setBackgroundLocationGranted(null);
      return;
    }
    try {
      const granted = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_BACKGROUND_LOCATION,
      );
      setBackgroundLocationGranted(granted);
    } catch {
      setBackgroundLocationGranted(false);
    }
  }, []);

  // Re-check whenever the screen is shown: the user may just have changed it in system settings.
  useFocusEffect(
    useCallback(() => {
      void refreshBackgroundLocation();
    }, [refreshBackgroundLocation]),
  );

  // Entitlement: the store is the authority, the cache is only for a flash-free first paint.
  useSyncExternalStore(subscribeEntitlement, getEntitlementVersion);
  const pro = getEntitlement().pro;

  useEffect(() => {
    void (async () => {
      await loadEntitlement();
      const owned = await restoreProUnlock();
      await setPro(owned);
      if (!owned) {
        setProProduct(await fetchProProduct());
      }
    })();
  }, []);

  const handleBuyPro = useCallback(async () => {
    if (proBusy) {
      return;
    }
    setProBusy(true);
    try {
      const result = await purchaseProUnlock();
      if (result.granted) {
        await setPro(true);
        Alert.alert("Thank you", "Ads are off. This purchase is tied to your Google account, so it comes back after reinstalling.");
      } else if (result.reason === "cancelled") {
        // No message: the user chose to back out.
      } else if (result.reason === "unavailable") {
        Alert.alert("Store unavailable", "Google Play could not be reached. Please try again in a moment.");
      } else {
        Alert.alert("Purchase did not complete", "Nothing was charged. Please try again, or use Restore if you already paid.");
      }
    } finally {
      setProBusy(false);
    }
  }, [proBusy]);

  const handleRestorePro = useCallback(async () => {
    if (proBusy) {
      return;
    }
    setProBusy(true);
    try {
      const owned = await restoreProUnlock();
      await setPro(owned);
      Alert.alert(
        owned ? "Purchase restored" : "Nothing to restore",
        owned
          ? "Ads are off on this device."
          : "No purchase was found on this Google account.",
      );
    } finally {
      setProBusy(false);
    }
  }, [proBusy]);

  const handleExportLogs = useCallback(async () => {
    setDiagnosticsBusy(true);
    try {
      const text = await exportLogs();
      await Share.share({ title: "GPS Reminder diagnostics", message: text });
      log.info("app", "Diagnostics log exported");
    } catch (error) {
      log.error("app", "Failed to export diagnostics log", { error: String(error) });
    } finally {
      setDiagnosticsBusy(false);
    }
  }, []);

  const handleClearLogs = useCallback(async () => {
    setDiagnosticsBusy(true);
    try {
      await clearLogs();
    } finally {
      setDiagnosticsBusy(false);
    }
  }, []);

  // Request notification permission.
  const handleRequestPermission = useCallback(async () => {
    setLoading(true);
    try {
      const status = await notificationService.requestPermission();
      setNotificationStatus(status);
      if (status === "authorized") {
        // Update the notification channel with current preferences.
        await updateNotificationChannel();
      }
    } catch (err) {
      console.warn("[Settings] Failed to request permission:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Update the Android notification channel when sound/vibration toggles change.
  const updateNotificationChannel = useCallback(async () => {
    const currentSettings = getSettings();
    await notificationService.createChannel({
      id: "gps_reminder_default",
      name: "GPS Reminders",
      sound: currentSettings.notificationSoundEnabled ? "default" : null,
      vibrationPattern: currentSettings.notificationVibrationEnabled
        ? [200, 100, 200]
        : undefined,
      importance: 3, // AndroidImportance.HIGH
    });
  }, []);

  // Wire sound/vibration toggles to update the channel.
  const handleSoundToggle = useCallback(
    async (enabled: boolean) => {
      setNotificationSoundEnabled(enabled);
      await updateNotificationChannel();
    },
    [updateNotificationChannel],
  );

  const handleVibrationToggle = useCallback(
    async (enabled: boolean) => {
      setNotificationVibrationEnabled(enabled);
      await updateNotificationChannel();
    },
    [updateNotificationChannel],
  );

  // Load and show one rewarded video. No reward is granted yet, so the outcome is only
  // acknowledged: the point of this row for now is to let a willing user support the app.
  const handleWatchSupportVideo = useCallback(async () => {
    if (supportVideoBusy) {
      return;
    }
    setSupportVideoBusy(true);
    try {
      const result = await showRewardedAd();
      if (result.earned) {
        Alert.alert("Thank you", "That is one more minute of development. Thank you for watching.");
      } else if (result.reason === "closed-early") {
        Alert.alert("Video closed", "Watch to the end next time to support PinPing.");
      } else {
        Alert.alert(
          "No video available",
          "No video could be loaded right now. Please try again later.",
        );
      }
    } finally {
      setSupportVideoBusy(false);
    }
  }, [supportVideoBusy]);

  // Send a test notification.

  // Permission status label.
  const getPermissionLabel = (): string => {
    switch (notificationStatus) {
      case "authorized":
        return "Notifications On";
      case "denied":
        return "Notifications Off — tap to enable";
      case "unspecified":
        return "Request Notifications";
      default:
        return "Notifications Off";
    }
  };

  const getPermissionStatusText = (): string => {
    switch (notificationStatus) {
      case "authorized":
        return "You will receive reminders when you arrive at your locations.";
      case "denied":
        return "Notifications are disabled. Tap 'Open Settings' to enable them.";
      case "unspecified":
        return "We need your permission to send reminders when you arrive at locations.";
      default:
        return "";
    }
  };

  const isPermissionGranted = notificationStatus === "authorized";

  return (
    <SafeArea style={styles.container} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Title lives in the navigator header — no in-screen heading. */}

        {/* Notifications section */}
        <View style={styles.section}>
          <SectionTitle>Notifications</SectionTitle>

          {/* Permission status */}
          <View style={styles.permissionStatusRow}>
            <Text style={[Typography.bodySmall, { flex: 1 }]}>
              {getPermissionStatusText()}
            </Text>
          </View>

          {/* Permission request / status button */}
          {notificationStatus === "denied" ? (
            <PressableArea
              testID="settings.notifications.openSystemSettings"
              accessibilityLabel="Open system settings for notifications"
              accessibilityRole="button"
              onPress={openSystemSettings}
              style={[styles.permissionButton, styles.glassButton]}
            >
              <Text style={styles.permissionButtonText}>Open Settings</Text>
            </PressableArea>
          ) : notificationStatus === "unspecified" ? (
            <PressableArea
              testID="settings.notifications.requestPermission"
              accessibilityLabel="Request notification permission"
              accessibilityRole="button"
              onPress={handleRequestPermission}
              disabled={loading}
              style={[
                styles.permissionButton,
                styles.glassButton,
                loading && styles.disabledButton,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                {loading ? "Requesting..." : getPermissionLabel()}
              </Text>
            </PressableArea>
          ) : (
            <View style={styles.permissionButton}>
              <Text style={styles.primaryButtonText}>✓ {getPermissionLabel()}</Text>
            </View>
          )}

          <SettingRow
            label="Enable notifications"
            enabled={settings.notificationsEnabled}
            onToggle={() => {
              const newVal = !settings.notificationsEnabled;
              setNotificationsEnabled(newVal);
              if (newVal && notificationStatus === "authorized") {
                updateNotificationChannel();
              }
            }}
          />
          <SettingRow
            label="Sound"
            enabled={settings.notificationSoundEnabled}
            onToggle={() => handleSoundToggle(!settings.notificationSoundEnabled)}
          />
          <SettingRow
            label="Vibration"
            enabled={settings.notificationVibrationEnabled}
            onToggle={() => handleVibrationToggle(!settings.notificationVibrationEnabled)}
          />

        </View>
        
        {/* Diagnostics — available in release builds so field problems can be exported. */}
        <SectionDivider />
        <View style={styles.section}>
          <SectionTitle>Help</SectionTitle>
          <View style={styles.permissionRow}>
            <Text style={Typography.body}>How PinPing works</Text>
            <PressableArea
              testID="settings.help.onboarding"
              accessibilityLabel="Show the introduction again"
              accessibilityRole="button"
              onPress={() => navigation.navigate("Onboarding")}
              style={[styles.permissionButton, styles.glassButton]}
            >
              <Text style={styles.permissionButtonText}>Show</Text>
            </PressableArea>
          </View>
        </View>
        
        <SectionDivider />

        {/* Remove ads — one payment, no subscription. Hidden once owned, because a paid user should
            not keep seeing a buy button. */}
        {!pro ? (
          <View style={styles.section}>
            <SectionTitle>Remove ads</SectionTitle>
            <Text style={[Typography.caption, styles.supportBlurb]}>
              One payment, no subscription. Removes the banner for good and is tied to your Google
              account, so it returns after a reinstall.
            </Text>
            <PressableArea
              testID="settings.pro.buy"
              accessibilityLabel={`Remove ads for ${proProduct?.priceLabel ?? FALLBACK_PRICE_LABEL}`}
              accessibilityRole="button"
              accessibilityState={{ busy: proBusy, disabled: proBusy }}
              disabled={proBusy}
              onPress={() => {
                void handleBuyPro();
              }}
              style={[styles.supportButton, styles.glassButton, proBusy && styles.supportButtonBusy]}
            >
              <Text style={styles.supportButtonText}>
                {proBusy ? "Opening Google Play…" : `Remove ads — ${proProduct?.priceLabel ?? FALLBACK_PRICE_LABEL}`}
              </Text>
            </PressableArea>
            {proProduct && !proProduct.available ? (
              <Text style={[Typography.caption, styles.proUnavailable]}>
                The store has not published this product yet, so the purchase will fail. This is expected
                until it is created in Play Console.
              </Text>
            ) : null}
            <PressableArea
              testID="settings.pro.restore"
              accessibilityLabel="Restore a previous purchase"
              accessibilityRole="button"
              disabled={proBusy}
              onPress={() => {
                void handleRestorePro();
              }}
              style={styles.proRestore}
            >
              <Text style={styles.proRestoreText}>Restore purchase</Text>
            </PressableArea>
          </View>
        ) : (
          <View style={styles.section}>
            <SectionTitle>Remove ads</SectionTitle>
            <Text style={Typography.body}>Ads are off. Thank you for supporting PinPing.</Text>
          </View>
        )}

        <SectionDivider />

        {/* Support — an optional way to help the app without paying. */}
        <View style={styles.section}>
          <SectionTitle>Support PinPing</SectionTitle>
          <Text style={[Typography.caption, styles.supportBlurb]}>
            PinPing is free and has no subscription. Watching a short video is an optional way to
            support development.
          </Text>
          <PressableArea
            testID="settings.support.watchVideo"
            accessibilityLabel="Watch a video to support PinPing"
            accessibilityRole="button"
            accessibilityState={{ busy: supportVideoBusy, disabled: supportVideoBusy }}
            disabled={supportVideoBusy}
            onPress={() => {
              void handleWatchSupportVideo();
            }}
            style={[styles.supportButton, styles.glassButton, supportVideoBusy && styles.supportButtonBusy]}
          >
            <Text style={styles.supportButtonText}>
              {supportVideoBusy ? "Loading video…" : "Watch a video"}
            </Text>
          </PressableArea>
        </View>

        <SectionDivider />

        {/* Permissions section */}
        <View style={styles.section}>
          <SectionTitle>Permissions</SectionTitle>
          <View style={styles.permissionRow}>
            <Text style={Typography.body}>Location permission</Text>
            <PressableArea
              testID="settings.permissions.openSystemSettings"
              accessibilityLabel="Open system settings"
              accessibilityRole="button"
              onPress={openSystemSettings}
              style={[styles.permissionButton, styles.glassButton]}
            >
              <Text style={styles.permissionButtonText}>Open Settings</Text>
            </PressableArea>
          </View>

          {Platform.OS === "android" && (
            <View style={styles.permissionRow}>
              <View style={{ flex: 1 }}>
                <Text style={Typography.body}>Background location</Text>
                <Text style={Typography.caption}>
                  {backgroundLocationGranted === null
                    ? "Checking…"
                    : backgroundLocationGranted
                      ? "Allowed all the time"
                      : "Required for alerts while the app is closed"}
                </Text>
              </View>
              <PressableArea
                testID="settings.permissions.backgroundLocation"
                accessibilityLabel="Open system settings to allow background location"
                accessibilityRole="button"
                onPress={() => {
                  void (async () => {
                    const result = await requestBackgroundLocationPermission();
                    log.info("permission", "Background location prompt from Settings", { result });
                    // Give the settings screen a moment before re-reading the grant state.
                    setTimeout(() => {
                      void refreshBackgroundLocation();
                    }, 800);
                  })();
                }}
                style={[styles.permissionButton, styles.glassButton]}
              >
                <Text style={styles.permissionButtonText}>Allow</Text>
              </PressableArea>
            </View>
          )}
        </View>

        <SectionDivider />

        {/* Privacy section */}
        <View style={styles.section}>
          <SectionTitle>Privacy &amp; security</SectionTitle>
          <Text style={[Typography.bodySmall, { marginBottom: Spacing.sm }]}>
            Your reminders, places and location stay on this phone. See exactly what is stored, manage
            ad choices, or delete your data.
          </Text>
          <View style={styles.permissionRow}>
            <Text style={Typography.body}>What PinPing stores</Text>
            <PressableArea
              testID="settings.privacy.open"
              accessibilityLabel="Open privacy and security information"
              accessibilityRole="button"
              onPress={() => navigation.navigate("PrivacySecurity")}
              style={[styles.permissionButton, styles.glassButton]}
            >
              <Text style={styles.permissionButtonText}>Open</Text>
            </PressableArea>
          </View>
          <View style={styles.permissionRow}>
            <Text style={Typography.body}>Privacy policy</Text>
            <PressableArea
              testID="settings.privacy.policy"
              accessibilityLabel="Open the privacy policy"
              accessibilityRole="button"
              onPress={() => {
                void (async () => {
                  try {
                    await Linking.openURL(PRIVACY_POLICY_URL);
                  } catch (error) {
                    log.warn("app", "Could not open privacy policy", { error: String(error) });
                  }
                })();
              }}
              style={[styles.permissionButton, styles.glassButton]}
            >
              <Text style={styles.permissionButtonText}>Open</Text>
            </PressableArea>
          </View>
        </View>

        <SectionDivider />

        {/* Developer Tools section (visible only in Developer Mode) */}
        {isDeveloperMode() && (
          <>
            <SectionDivider />
            <View style={styles.section}>
              <Text style={[Typography.bodySmall, { marginBottom: Spacing.sm }]}>Developer Tools</Text>
              <DeveloperGeofenceControls />
            </View>
            <SectionDivider />
          </>
        )}

        <View style={styles.section}>
          <SectionTitle>Diagnostics</SectionTitle>
          <Text style={[Typography.caption, { marginBottom: Spacing.sm }]}>
            Arrival detection keeps a local log of geofence events and status changes.
          </Text>
          <View style={styles.permissionRow}>
            <PressableArea
              testID="settings.diagnostics.exportLogs"
              accessibilityLabel="Export diagnostics log"
              accessibilityRole="button"
              disabled={diagnosticsBusy}
              onPress={handleExportLogs}
              style={[styles.permissionButton, styles.glassButton]}
            >
              <Text style={styles.permissionButtonText}>{diagnosticsBusy ? "Working…" : "Export logs"}</Text>
            </PressableArea>
            <PressableArea
              testID="settings.diagnostics.clearLogs"
              accessibilityLabel="Clear diagnostics log"
              accessibilityRole="button"
              disabled={diagnosticsBusy}
              onPress={handleClearLogs}
              style={[styles.permissionButton, styles.glassButton]}
            >
              <Text style={styles.permissionButtonText}>Clear logs</Text>
            </PressableArea>
          </View>
        </View>

        {/* About section */}
        <View style={styles.section}>
          <SectionTitle>About</SectionTitle>
          <Text style={[Typography.caption, { marginTop: Spacing.xs }]}>PinPing v{APP_VERSION}</Text>
        </View>
      </ScrollView>
    </SafeArea>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    padding: Spacing.md,
  },
  section: {
    marginBottom: Spacing.lg,
  },
  toggleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: Spacing.sm,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: Colors.borderGlass,
    marginBottom: Spacing.lg,
  },
  permissionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  permissionButton: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  glassButton: {
    backgroundColor: Colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    borderRadius: BorderRadius.sm,
  },
  permissionButtonText: {
    ...Typography.bodySmall,
    color: Colors.signalRed,
  },
  supportBlurb: {
    marginBottom: Spacing.sm,
  },
  supportButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.md,
  },
  supportButtonBusy: {
    opacity: 0.6,
  },
  supportButtonText: {
    ...Typography.body,
    color: Colors.signalRed,
  },
  proUnavailable: {
    color: Colors.textMuted,
    marginTop: Spacing.xs,
  },
  proRestore: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: Spacing.xs,
  },
  proRestoreText: {
    ...Typography.caption,
    color: Colors.textMuted,
    textDecorationLine: "underline",
  },
  switchTrack: {
    width: 48,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.disabledFill,
    padding: 3,
  },
  switchTrackOn: {
    backgroundColor: Colors.signalRed,
  },
  switchThumb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#FFFFFF",
  },
  switchThumbOn: {
    alignSelf: "flex-end",
  },
  permissionStatusRow: {
    marginBottom: Spacing.sm,
  },
  disabledButton: {
    opacity: 0.5,
  },
  primaryButtonText: {
    ...Typography.bodySmall,
    color: Colors.textPrimary,
  },
});
