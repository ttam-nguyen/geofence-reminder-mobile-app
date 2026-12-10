// Entitlement store — the "remove ads" flag.
//
// AsyncStorage is a cache, not the authority: the store (Play) decides who owns the unlock, and
// `billingService.restoreProUnlock()` re-checks on launch. The cache exists so the banner does not
// flash for an owner while the store round-trip is in flight.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { log } from "../services/logger";

const STORAGE_KEY = "pinping.entitlements.v1";

export interface EntitlementState {
  /** True when this account owns the ad-free unlock. */
  pro: boolean;
  /** True once the store has answered at least once this session. */
  resolved: boolean;
}

type Listener = () => void;

let listeners: Listener[] = [];
let version = 0;
let state: EntitlementState = { pro: false, resolved: false };
let loaded = false;

export function getEntitlementVersion(): number {
  return version;
}

export function getEntitlement(): EntitlementState {
  return state;
}

/** True when the UI should hide ads. Ads stay visible until both the cache and the store agree. */
export function isPro(): boolean {
  return state.pro;
}

export function subscribeEntitlement(listener: Listener): () => void {
  listeners.push(listener);
  return () => {
    listeners = listeners.filter(l => l !== listener);
  };
}

function notify(): void {
  version++;
  listeners.forEach(listener => listener());
}

/** Read the cached flag. Safe to call repeatedly; the work happens once. */
export async function loadEntitlement(): Promise<void> {
  if (loaded) {
    return;
  }
  loaded = true;

  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return;
    }
    const parsed = JSON.parse(raw) as Partial<EntitlementState>;
    if (parsed.pro === true) {
      state = { ...state, pro: true };
      notify();
    }
  } catch (error) {
    // A corrupt cache must not block the app; the store check will correct it.
    log.warn("billing", "Could not read the cached entitlement", { error: String(error) });
  }
}

/** Apply the authoritative answer from the store. */
export async function setPro(pro: boolean): Promise<void> {
  const next: EntitlementState = { pro, resolved: true };
  if (state.pro === next.pro && state.resolved === next.resolved) {
    return;
  }

  state = next;
  notify();

  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ pro }));
  } catch (error) {
    log.warn("billing", "Could not cache the entitlement", { error: String(error) });
  }
}

/** Test seam: forget the cached flag and the loaded guard. */
export async function resetEntitlementForTests(): Promise<void> {
  loaded = false;
  state = { pro: false, resolved: false };
  listeners = [];
  version = 0;
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
