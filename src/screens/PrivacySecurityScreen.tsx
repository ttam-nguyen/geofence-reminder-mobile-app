// Privacy & Security — the in-app page that answers "what do you know about me, and how do I get rid
// of it?" without sending anyone to a website.
//
// Why it exists: both stores expect a privacy policy reachable from inside the app, Google expects an
// ad-consent escape hatch for EEA users, and a reminder app that stores someone's home and workplace
// has to make deletion obvious. Everything below is wired to real code paths, not a static page.

import React, { useCallback, useState } from "react";
import { Alert, Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView as SafeArea } from "react-native-safe-area-context";
import { Colors, Spacing, Typography, BorderRadius } from "../theme";
import { PressableArea } from "../components/PressableArea";
import { store } from "../stores/reminderStore";
import { listPlaces, removePlace } from "../stores/placeStore";
import { clearLogs, log } from "../services/logger";
import { notificationService } from "../services/notificationService";
import { showAdPrivacyOptions, USE_TEST_ADS } from "../services/adService";
import { APP_VERSION } from "../config/version";
import {
  GOOGLE_AD_SETTINGS_URL,
  PRIVACY_POLICY_URL,
  isPlaceholderUrl,
} from "../config/legal";
import { openAppSettings } from "../utils/appSettings";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Text style={[Typography.bodySmall, styles.sectionTitle]}>{children}</Text>;
}

function Body({ children }: { children: React.ReactNode }) {
  return <Text style={[Typography.caption, styles.body]}>{children}</Text>;
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.bulletRow}>
      <Text style={[Typography.caption, styles.bulletDot]}>•</Text>
      <Text style={[Typography.caption, styles.bulletText]}>{children}</Text>
    </View>
  );
}

function Row({
  label,
  hint,
  action,
  actionLabel = "Open",
  testID,
  destructive,
  disabled,
}: {
  label: string;
  hint?: string;
  action: () => void;
  actionLabel?: string;
  testID: string;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={Typography.body}>{label}</Text>
        {hint ? <Text style={[Typography.caption, styles.rowHint]}>{hint}</Text> : null}
      </View>
      <PressableArea
        testID={testID}
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{ disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={action}
        style={[styles.button, destructive && styles.buttonDestructive, disabled && styles.buttonDisabled]}
      >
        <Text style={[styles.buttonText, destructive && styles.buttonTextDestructive]}>
          {actionLabel}
        </Text>
      </PressableArea>
    </View>
  );
}

type BusyAction = "reminders" | "places" | "logs" | "everything" | "consent" | null;

export function PrivacySecurityScreen() {
  const [busy, setBusy] = useState<BusyAction>(null);

  const openUrl = useCallback(async (url: string, name: string) => {
    if (isPlaceholderUrl(url)) {
      Alert.alert(
        `${name} not published yet`,
        "This link is not live in this build. Email support and we will send it to you.",
      );
      return;
    }
    try {
      await Linking.openURL(url);
    } catch (error) {
      log.warn("app", "Could not open link", { name, error: String(error) });
      Alert.alert("Could not open the page", "Check your internet connection and try again.");
    }
  }, []);

  const deleteAllReminders = useCallback(async () => {
    setBusy("reminders");
    try {
      const reminders = await store.findAll();
      // deleteById also unregisters the native geofence, so no orphaned watches are left behind.
      for (const reminder of reminders) {
        await store.deleteById(reminder.id);
      }
      await notificationService.cancelAllNotifications();
      log.info("app", "All reminders deleted from Privacy screen", { count: reminders.length });
      Alert.alert("Reminders deleted", `${reminders.length} reminder(s) removed. This cannot be undone.`);
    } catch (error) {
      log.error("app", "Failed to delete all reminders", { error: String(error) });
      Alert.alert("Could not delete", "Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }, []);

  const deleteAllPlaces = useCallback(async () => {
    setBusy("places");
    try {
      const places = await listPlaces();
      for (const place of places) {
        await removePlace(place.id);
      }
      log.info("app", "All saved places deleted from Privacy screen", { count: places.length });
      Alert.alert("Saved places deleted", `${places.length} place(s) removed. You can delete the app to remove everything else.`);
    } catch (error) {
      log.error("app", "Failed to delete saved places", { error: String(error) });
      Alert.alert("Could not delete", "Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }, []);

  const deleteDiagnostics = useCallback(async () => {
    setBusy("logs");
    try {
      await clearLogs();
      Alert.alert("Diagnostics cleared", "The troubleshooting log on this phone is now empty.");
    } catch (error) {
      log.error("app", "Failed to clear logs", { error: String(error) });
      Alert.alert("Could not clear", "Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }, []);

  const deleteEverything = useCallback(() => {
    Alert.alert(
      "Delete all PinPing data?",
      "This deletes every reminder, every saved place and the troubleshooting log on this phone. It cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete everything",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setBusy("everything");
              try {
                const reminders = await store.findAll();
                for (const reminder of reminders) {
                  await store.deleteById(reminder.id);
                }
                const places = await listPlaces();
                for (const place of places) {
                  await removePlace(place.id);
                }
                await notificationService.cancelAllNotifications();
                await clearLogs();
                log.info("app", "All local data deleted from Privacy screen");
                Alert.alert(
                  "Everything deleted",
                  "PinPing no longer stores anything about you on this phone.",
                );
              } catch (error) {
                log.error("app", "Failed to delete all data", { error: String(error) });
                Alert.alert("Could not finish", "Part of the data may remain. Please try again.");
              } finally {
                setBusy(null);
              }
            })();
          },
        },
      ],
    );
  }, []);

  const manageAdConsent = useCallback(async () => {
    setBusy("consent");
    try {
      const result = await showAdPrivacyOptions();
      if (!result.shown && result.reason === "not-required") {
        Alert.alert(
          "No ad choices to manage here",
          "Google only asks for ad consent in some regions. You can still reset your advertising ID in your device's Google settings.",
        );
      } else if (!result.shown) {
        Alert.alert(
          "Choices unavailable",
          "The ad privacy form could not open. Check your connection and try again.",
        );
      }
    } finally {
      setBusy(null);
    }
  }, []);

  const nothingBusy = busy === null;

  return (
    <SafeArea style={styles.container} edges={["left", "right", "bottom"]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={[Typography.h3, styles.lead]}>Your data stays on your phone</Text>
        <Body>
          PinPing has no account and no server. Nobody at PinPing can see your reminders, your places,
          or where you have been. The only data that leaves this phone is an address you search for
          and the ads you are shown.
        </Body>

        <View style={styles.section}>
          <SectionTitle>What is stored on this phone</SectionTitle>
          <Bullet>Reminders: the title, note, coordinates, address, radius and status.</Bullet>
          <Bullet>Saved places: the name you gave them and their coordinates.</Bullet>
          <Bullet>Your notification choices: on or off, sound, vibration.</Bullet>
          <Bullet>
            A troubleshooting log: event names, distances and permission states, kept 14 days and only
            sent anywhere if you export it.
          </Bullet>
          <Bullet>
            Your location is compared with your saved places on this phone. It is not uploaded.
          </Bullet>
        </View>

        <View style={styles.section}>
          <SectionTitle>Policies</SectionTitle>
          <Row
            testID="privacy.policy.open"
            label="Privacy policy"
            hint="The full version of everything on this page"
            action={() => void openUrl(PRIVACY_POLICY_URL, "Privacy policy")}
          />
        </View>

        <View style={styles.section}>
          <SectionTitle>Ads</SectionTitle>
          <Body>
            {USE_TEST_ADS
              ? "This build shows test ads only. Real ads start when the store build ships."
              : "PinPing shows a banner on the home screen and offers an optional video you can watch to support development. Ads come from Google AdMob."}
          </Body>
          <Body>
            Google uses your device&apos;s advertising ID to pick and measure ads. PinPing never receives
            that data, does not build a profile about you, and does not personalise ads itself.
          </Body>
          <Row
            testID="privacy.ads.consent"
            label="Ad privacy choices"
            hint="Change or withdraw consent for personalised ads, where your region requires it"
            action={() => void manageAdConsent()}
            actionLabel={busy === "consent" ? "Opening…" : "Manage"}
            disabled={!nothingBusy}
          />
          <Row
            testID="privacy.ads.deviceSettings"
            label="Reset your advertising ID"
            hint="Opens Google's own settings page, outside PinPing"
            action={() => void openUrl(GOOGLE_AD_SETTINGS_URL, "Google ad settings")}
          />
        </View>

        <View style={styles.section}>
          <SectionTitle>Delete your data</SectionTitle>
          <Body>
            Deleting is immediate and permanent. There is no copy for us to restore, because there is no
            copy at all.
          </Body>
          <Row
            testID="privacy.delete.reminders"
            label="Delete all reminders"
            hint="Also stops the background checks for those places"
            action={() => {
              Alert.alert(
                "Delete all reminders?",
                "Every reminder on this phone will be removed. This cannot be undone.",
                [
                  { text: "Cancel", style: "cancel" },
                  { text: "Delete", style: "destructive", onPress: () => void deleteAllReminders() },
                ],
              );
            }}
            actionLabel={busy === "reminders" ? "Deleting…" : "Delete"}
            disabled={!nothingBusy}
            destructive
          />
          <Row
            testID="privacy.delete.places"
            label="Delete saved places"
            hint="Includes the recent searches the app remembers"
            action={() => {
              Alert.alert(
                "Delete saved places?",
                "Every saved and recent place will be removed. This cannot be undone.",
                [
                  { text: "Cancel", style: "cancel" },
                  { text: "Delete", style: "destructive", onPress: () => void deleteAllPlaces() },
                ],
              );
            }}
            actionLabel={busy === "places" ? "Deleting…" : "Delete"}
            disabled={!nothingBusy}
            destructive
          />
          <Row
            testID="privacy.delete.diagnostics"
            label="Clear troubleshooting log"
            hint="Useful before sharing this phone or sending a bug report"
            action={() => void deleteDiagnostics()}
            actionLabel={busy === "logs" ? "Clearing…" : "Clear"}
            disabled={!nothingBusy}
          />
          <Row
            testID="privacy.delete.everything"
            label="Delete everything"
            hint="Reminders, places, log and pending notifications, in one step"
            action={deleteEverything}
            actionLabel={busy === "everything" ? "Deleting…" : "Delete all"}
            disabled={!nothingBusy}
            destructive
          />
          <Row
            testID="privacy.delete.uninstall"
            label="Uninstall the app"
            hint="Removes all PinPing data from this phone"
            action={() => void openAppSettings("privacy screen uninstall hint")}
            actionLabel="App info"
          />
        </View>

        <View style={styles.section}>
          <SectionTitle>Security</SectionTitle>
          <Bullet>Data sits in the app&apos;s private storage, which Android keeps other apps out of.</Bullet>
          <Bullet>Address searches and ad requests use encrypted HTTPS connections.</Bullet>
          <Bullet>There are no passwords to steal, because there is no account.</Bullet>
          <Bullet>PinPing runs no analytics, crash reporting or tracking software.</Bullet>
          <Bullet>
            Location permission can be changed at any time in Android settings. Withdrawing it stops
            arrival alerts but leaves your reminders intact.
          </Bullet>
          <Row
            testID="privacy.security.permissions"
            label="App permissions"
            hint={Platform.OS === "android" ? "Location, notifications and battery settings" : "Location and notifications"}
            action={() => void openAppSettings("privacy screen permissions")}
            actionLabel="Open"
          />
        </View>

        <View style={styles.section}>
          <SectionTitle>Questions</SectionTitle>
          <Body>
            If something here is unclear, or you want data handled differently, uninstall the app and
            write to the support address in the store listing. A person reads it.
          </Body>
        </View>

        <Text style={[Typography.caption, styles.footer]}>PinPing {APP_VERSION}</Text>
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
    paddingBottom: Spacing.xxl,
    gap: Spacing.md,
  },
  lead: {
    marginTop: Spacing.xs,
  },
  section: {
    gap: Spacing.xs,
  },
  sectionTitle: {
    marginTop: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  body: {
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  bulletRow: {
    flexDirection: "row",
    gap: Spacing.xs,
    paddingRight: Spacing.sm,
  },
  bulletDot: {
    color: Colors.textMuted,
    lineHeight: 20,
  },
  bulletText: {
    flex: 1,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowHint: {
    color: Colors.textMuted,
  },
  button: {
    minWidth: 76,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  buttonDestructive: {
    borderColor: Colors.danger,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    ...Typography.bodySmall,
    color: Colors.signalRed,
  },
  buttonTextDestructive: {
    color: Colors.danger,
  },
  footer: {
    textAlign: "center",
    color: Colors.textMuted,
    marginTop: Spacing.md,
  },
});
