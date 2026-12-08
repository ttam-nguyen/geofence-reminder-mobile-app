// Legal and hosted-document URLs.
//
// One place for every link the app opens that leaves for the web. Keeping them here means the store
// listing, the in-app Privacy screen and the Play data-safety answers cannot drift apart.

/**
 * Hosted privacy policy. Must load without a login and must mention AdMob, because the app serves
 * ads. Source text: docs/PRIVACY_POLICY.md.
 */
export const PRIVACY_POLICY_URL = 'https://mytechvalet.net/PRIVACY_POLICY.txt';


/** Google's own page for resetting or deleting the advertising ID, outside our app. */
export const GOOGLE_AD_SETTINGS_URL = 'https://adssettings.google.com/';

/**
 * True when a URL is still a placeholder. The Privacy screen shows the row but refuses to open it,
 * so a half-published build never sends a user to a dead page.
 */
export function isPlaceholderUrl(url: string): boolean {
  return !url.startsWith('https://') || url.includes('example.com');
}
