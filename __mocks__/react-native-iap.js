// Mock for react-native-iap — the store is not reachable under Jest.
// Mirrors the surface billingService uses, and lets a test drive the purchase listeners.

const listeners = {
  purchaseUpdated: [],
  purchaseError: [],
};

const fetchProducts = jest.fn(() =>
  Promise.resolve([
    {
      id: 'pinping_pro_unlock',
      displayPrice: '$4.99',
      title: 'Remove ads',
      type: 'in-app',
      platform: 'android',
    },
  ]),
);

const requestPurchase = jest.fn(() => Promise.resolve(null));
const finishTransaction = jest.fn(() => Promise.resolve());
const getAvailablePurchases = jest.fn(() => Promise.resolve([]));
const initConnection = jest.fn(() => Promise.resolve(true));
const endConnection = jest.fn(() => Promise.resolve(true));

function makeSubscription(bucket) {
  return listener => {
    bucket.push(listener);
    return {
      remove: () => {
        const index = bucket.indexOf(listener);
        if (index >= 0) {
          bucket.splice(index, 1);
        }
      },
    };
  };
}

const purchaseUpdatedListener = jest.fn(makeSubscription(listeners.purchaseUpdated));
const purchaseErrorListener = jest.fn(makeSubscription(listeners.purchaseError));

module.exports = {
  __esModule: true,
  initConnection,
  endConnection,
  fetchProducts,
  requestPurchase,
  finishTransaction,
  getAvailablePurchases,
  purchaseUpdatedListener,
  purchaseErrorListener,
  // Test helpers, not part of the real API.
  __listeners: listeners,
  __emitPurchase: purchase => listeners.purchaseUpdated.forEach(fn => fn(purchase)),
  __emitPurchaseError: error => listeners.purchaseError.forEach(fn => fn(error)),
  __reset: () => {
    listeners.purchaseUpdated.length = 0;
    listeners.purchaseError.length = 0;
    jest.clearAllMocks();
  },
};
