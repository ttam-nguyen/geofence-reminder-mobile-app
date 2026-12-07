// Mock for react-native-google-mobile-ads — native SDK is unavailable under Jest.
// Mirrors the parts of the public API this app uses so screens can render in tests.

const React = require('react');
const { View } = require('react-native');

const BannerAd = React.forwardRef((props, ref) =>
  React.createElement(View, { ...props, ref, testID: props.testID ?? 'ad.banner' }),
);

const mobileAds = () => ({
  initialize: jest.fn(() => Promise.resolve()),
  setRequestConfiguration: jest.fn(() => Promise.resolve()),
});

const AdsConsent = {
  requestInfoUpdate: jest.fn(() => Promise.resolve({})),
  gatherConsent: jest.fn(() => Promise.resolve({})),
};

const MaxAdContentRating = {
  G: 'G',
  PG: 'PG',
  T: 'T',
  MA: 'MA',
  Unspecified: '',
};

const BannerAdSize = {
  BANNER: 'BANNER',
  LARGE_BANNER: 'LARGE_BANNER',
  MEDIUM_RECTANGLE: 'MEDIUM_RECTANGLE',
  FULL_BANNER: 'FULL_BANNER',
  LEADERBOARD: 'LEADERBOARD',
  ANCHORED_ADAPTIVE_BANNER: 'ANCHORED_ADAPTIVE_BANNER',
  LARGE_ANCHORED_ADAPTIVE_BANNER: 'LARGE_ANCHORED_ADAPTIVE_BANNER',
  INLINE_ADAPTIVE_BANNER: 'INLINE_ADAPTIVE_BANNER',
};

const AdEventType = {
  LOADED: 'loaded',
  ERROR: 'error',
  OPENED: 'opened',
  CLICKED: 'clicked',
  LEFT_APPLICATION: 'left_application',
  CLOSED: 'closed',
  IMPRESSION: 'impression',
};

const RewardedAdEventType = {
  LOADED: 'rewarded_loaded',
  EARNED_REWARD: 'rewarded_earned_reward',
};

/** Stand-in for a rewarded ad. Tests drive it by calling the captured listeners. */
function createRewardedAd(unitId) {
  return {
    unitId,
    loaded: false,
    load: jest.fn(),
    show: jest.fn(() => Promise.resolve()),
    addAdEventListener: jest.fn(() => jest.fn()),
  };
}

const RewardedAd = {
  createForAdRequest: jest.fn((unitId, options) => createRewardedAd(unitId, options)),
};

const TestIds = {
  BANNER: 'ca-app-pub-3940256099942544/6300978111',
  ADAPTIVE_BANNER: 'ca-app-pub-3940256099942544/9214589741',
  REWARDED: 'ca-app-pub-3940256099942544/5224354917',
};

module.exports = {
  __esModule: true,
  default: mobileAds,
  MobileAds: mobileAds,
  mobileAds,
  AdsConsent,
  MaxAdContentRating,
  BannerAd,
  BannerAdSize,
  TestIds,
  RewardedAd,
  AdEventType,
  RewardedAdEventType,
};
