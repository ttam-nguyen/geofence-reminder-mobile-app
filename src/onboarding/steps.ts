/**
 * Onboarding content.
 *
 * Three pages, in the order the product explains itself: what it does, how the arrival rule works,
 * and what it needs from the system. The copy follows the platform guidance: value first, permission
 * second, and the permission page has one action so it never imitates the system dialog.
 *
 * The illustrations are the store screenshots (demo data, no real addresses), so the marketing and
 * the in-app explanation cannot drift apart.
 */

export type OnboardingPageId = 'value' | 'how' | 'permissions';

export interface OnboardingPage {
  id: OnboardingPageId;
  title: string;
  body: string;
  image: number;
  /** Shown as small print under the body on the permission page. */
  footnote?: string;
}

export const ONBOARDING_PAGES: OnboardingPage[] = [
  {
    id: 'value',
    title: 'PinPing reminds you when you arrive',
    body: 'Create a reminder and pin it to a place. PinPing will send you a notification shortly after you get there.',
    image: require('../assets/onboarding/page-3-create.png'),
  },
  {
    id: 'how',
    title: 'A 200-meter arrival zone',
    body: 'After you stay within 200 meters of your pinned spot for a couple of minutes, PinPing sends an alert straight to your phone.',
    image: require('../assets/onboarding/page-2-map.png'),
  },
  {
    id: 'permissions',
    title: 'Two permissions make it work',
    body: 'Notifications deliver your alerts. Location set to “Always” lets PinPing detect arrivals even when the app is closed. Your location never leaves your phone.',
    image: require('../assets/onboarding/page-1-home.png'),
    footnote: 'You can change both anytime in Settings.',
  },
];

/** AsyncStorage key. Versioned so a copy change can re-run the flow once. */
export const ONBOARDING_FLAG_KEY = 'geofence.onboarding.v3';

/** True when the flow should be shown: no flag stored, or a value we do not recognise. */
export function shouldShowOnboarding(stored: string | null | undefined): boolean {
  return stored !== 'done';
}
