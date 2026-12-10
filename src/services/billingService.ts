// Billing — the one-time "remove ads" purchase.
//
// Deliberately one product. A reminder app that charges once and then leaves the user alone fits the
// product, and a single non-consumable is the least code that can still be wrong: no renewals, no
// grace periods, no proration.
//
// There is no server, so the entitlement is (a) cached locally for instant UI, and (b) re-checked
// against the store on every launch with `getAvailablePurchases`, which is what makes "restore" work
// after a reinstall or on a second device signed into the same Play account.

import { Platform } from "react-native";
import {
  endConnection,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  type Purchase,
  type PurchaseError,
} from "react-native-iap";
import { log } from "./logger";

/**
 * Create this exact product ID in Play Console → Monetise → Products → In-app products.
 * It must match character for character; a typo returns an empty product list, not an error.
 */
export const PRO_UNLOCK_PRODUCT_ID = "pinping_pro_unlock";

/** Fallback label until the store answers with the real localised price. */
export const FALLBACK_PRICE_LABEL = "$4.99";

export interface ProProductInfo {
  /** Localised price string from the store, e.g. "$4.99". */
  priceLabel: string;
  title: string;
  available: boolean;
}

let connected = false;
let connectPromise: Promise<boolean> | null = null;

/** Connect to the store once per process. Returns false when billing is unavailable. */
export async function connectBilling(): Promise<boolean> {
  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    try {
      await initConnection();
      connected = true;
      log.info("billing", "Billing connected");
      return true;
    } catch (error) {
      log.warn("billing", "Billing unavailable", { error: String(error) });
      connectPromise = null;
      return false;
    }
  })();

  return connectPromise;
}

export async function disconnectBilling(): Promise<void> {
  if (!connected) {
    return;
  }
  try {
    await endConnection();
  } catch {
    // Losing the connection on teardown is not worth a log line.
  }
  connected = false;
  connectPromise = null;
}

/** Only the fields the UI shows, so the caller never touches store-specific shapes. */
interface StoreProductLike {
  id: string;
  displayPrice?: string | null;
  title?: string | null;
}

function toProductInfo(product: StoreProductLike | undefined): ProProductInfo {
  if (!product) {
    return { priceLabel: FALLBACK_PRICE_LABEL, title: "Remove ads", available: false };
  }
  return {
    priceLabel: product.displayPrice || FALLBACK_PRICE_LABEL,
    title: product.title || "Remove ads",
    available: true,
  };
}

/**
 * Ask the store what the unlock costs. Returns `available: false` when the product is missing from
 * the store — the usual cause is a product ID mismatch or a product not yet active in Play Console.
 */
export async function fetchProProduct(): Promise<ProProductInfo> {
  const ok = await connectBilling();
  if (!ok) {
    return toProductInfo(undefined);
  }

  try {
    const products = await fetchProducts({
      skus: [PRO_UNLOCK_PRODUCT_ID],
      type: "in-app",
    });
    const list = Array.isArray(products) ? products : [];
    const match = list.find(item => item.id === PRO_UNLOCK_PRODUCT_ID);
    if (!match) {
      log.warn("billing", "Unlock product not found in store", {
        productId: PRO_UNLOCK_PRODUCT_ID,
        returned: list.map(item => item.id),
      });
    }
    return toProductInfo(match);
  } catch (error) {
    log.warn("billing", "Could not fetch unlock product", { error: String(error) });
    return toProductInfo(undefined);
  }
}

/** True when a purchase record is for our unlock product. */
export function isProPurchase(purchase: Purchase): boolean {
  return purchase.productId === PRO_UNLOCK_PRODUCT_ID;
}

/**
 * Run the purchase flow. Resolves `granted` only after the store reports a purchase for our product
 * and the transaction has been acknowledged, so the UI never shows "unlocked" for a failed payment.
 *
 * Both delivery paths are handled because they differ by platform: the Play purchase sheet resolves
 * the request with the purchase, while StoreKit only fires the listener. Handling just one of them
 * hangs the promise on the other platform.
 */
export async function purchaseProUnlock(): Promise<{ granted: boolean; reason?: string }> {
  const ok = await connectBilling();
  if (!ok) {
    return { granted: false, reason: "unavailable" };
  }

  return new Promise(resolve => {
    let settled = false;
    const cleanups: Array<() => void> = [];

    const finish = (result: { granted: boolean; reason?: string }) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanups.forEach(fn => fn());
      resolve(result);
    };

    /** Acknowledge then report. Acknowledging twice is harmless; skipping it triggers a refund. */
    const grant = async (purchase: Purchase) => {
      try {
        await finishTransaction({ purchase, isConsumable: false });
        log.info("billing", "Unlock purchased and acknowledged");
        finish({ granted: true });
      } catch (error) {
        log.error("billing", "Could not finish the purchase", { error: String(error) });
        finish({ granted: false, reason: "acknowledge-failed" });
      }
    };

    const updated = purchaseUpdatedListener((purchase: Purchase) => {
      if (isProPurchase(purchase)) {
        void grant(purchase);
      }
    });
    cleanups.push(() => updated.remove());

    const failed = purchaseErrorListener((error: PurchaseError) => {
      const cancelled = String(error.code ?? "").toLowerCase().includes("cancel");
      log.warn("billing", "Purchase failed", { code: error.code, message: error.message });
      finish({ granted: false, reason: cancelled ? "cancelled" : "failed" });
    });
    cleanups.push(() => failed.remove());

    requestPurchase({
      request: {
        google: { skus: [PRO_UNLOCK_PRODUCT_ID] },
        apple: { sku: PRO_UNLOCK_PRODUCT_ID },
      },
      type: "in-app",
    })
      .then(result => {
        const list = Array.isArray(result) ? result : result ? [result] : [];
        const match = list.find(isProPurchase);
        if (match) {
          void grant(match);
        }
      })
      .catch((error: unknown) => {
        log.warn("billing", "Purchase request rejected", { error: String(error) });
        finish({ granted: false, reason: "failed" });
      });
  });
}

/**
 * Ask the store whether this account already owns the unlock. Used on launch and by "Restore".
 * This is the only authority: the local flag is a cache.
 */
export async function restoreProUnlock(): Promise<boolean> {
  const ok = await connectBilling();
  if (!ok) {
    return false;
  }

  try {
    const purchases = await getAvailablePurchases();
    const owns = purchases.some(isProPurchase);
    log.info("billing", "Restore check", { owned: owns, purchases: purchases.length });
    return owns;
  } catch (error) {
    log.warn("billing", "Restore check failed", { error: String(error) });
    return false;
  }
}
