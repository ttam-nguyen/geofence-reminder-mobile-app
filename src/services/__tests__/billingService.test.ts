import {
  finishTransaction,
  getAvailablePurchases,
  requestPurchase,
} from 'react-native-iap';
import {
  PRO_UNLOCK_PRODUCT_ID,
  isProPurchase,
  purchaseProUnlock,
  restoreProUnlock,
} from '../billingService';

const iap = require('react-native-iap');

/**
 * The purchase listener is attached only after `initConnection` resolves, so a test must wait for it
 * before emitting. Without this the promise never settles and Jest times out.
 */
async function waitForPurchaseListener(): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (iap.__listeners.purchaseUpdated.length > 0) {
      return;
    }
    await new Promise<void>(resolve => {
      setTimeout(resolve, 1);
    });
  }
  throw new Error('purchase listener was never registered');
}

function proPurchase(overrides: Record<string, unknown> = {}) {
  return {
    productId: PRO_UNLOCK_PRODUCT_ID,
    transactionId: 'txn-1',
    purchaseToken: 'token-1',
    platform: 'android',
    ...overrides,
  };
}

describe('billingService', () => {
  beforeEach(() => {
    iap.__reset();
  });

  it('recognises only our product as the unlock', () => {
    expect(isProPurchase(proPurchase() as never)).toBe(true);
    expect(isProPurchase(proPurchase({ productId: 'something_else' }) as never)).toBe(false);
  });

  it('grants the unlock and acknowledges the purchase when the store delivers it', async () => {
    const promise = purchaseProUnlock();
    // The mock resolves requestPurchase with null, so deliver the purchase through the listener.
    await waitForPurchaseListener();
    iap.__emitPurchase(proPurchase());

    await expect(promise).resolves.toEqual({ granted: true });
    expect(finishTransaction).toHaveBeenCalledWith({
      purchase: expect.objectContaining({ productId: PRO_UNLOCK_PRODUCT_ID }),
      isConsumable: false,
    });
  });

  it('reports a cancellation without granting anything', async () => {
    const promise = purchaseProUnlock();
    await waitForPurchaseListener();
    iap.__emitPurchaseError({ code: 'E_USER_CANCELLED', message: 'User cancelled' });

    await expect(promise).resolves.toEqual({ granted: false, reason: 'cancelled' });
    expect(finishTransaction).not.toHaveBeenCalled();
  });

  it('does not grant when the store delivers a different product', async () => {
    const promise = purchaseProUnlock();
    await waitForPurchaseListener();
    iap.__emitPurchase(proPurchase({ productId: 'not_ours' }));
    // The real flow only settles on our product, a cancellation or an error, so cancel to finish.
    iap.__emitPurchaseError({ code: 'E_UNKNOWN' });

    await expect(promise).resolves.toEqual({ granted: false, reason: 'failed' });
    expect(finishTransaction).not.toHaveBeenCalled();
  });

  it('treats an owned purchase as restored', async () => {
    (getAvailablePurchases as jest.Mock).mockResolvedValueOnce([proPurchase()]);
    await expect(restoreProUnlock()).resolves.toBe(true);
  });

  it('treats an empty purchase list as not owned', async () => {
    (getAvailablePurchases as jest.Mock).mockResolvedValueOnce([]);
    await expect(restoreProUnlock()).resolves.toBe(false);
  });

  it('asks the store for the documented product ID', async () => {
    await restoreProUnlock();
    expect(requestPurchase).not.toHaveBeenCalled();
    expect(getAvailablePurchases).toHaveBeenCalled();
    expect(PRO_UNLOCK_PRODUCT_ID).toBe('pinping_pro_unlock');
  });
});
