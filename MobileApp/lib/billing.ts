// NEON Glow: the Google Play subscription.
// (The subscription is sold as "NEON Glow"; code and settings keep the older internal name "plus".)
//
// Flow: the server says whether Plus is on sale and gives us an account id ->
// Play's billing sheet sells the subscription with that id attached -> we send
// the purchase token to /api/billing/play/verify, which checks it with Google
// and turns Plus on -> only then do we finish (acknowledge) the transaction.
// If the app dies mid-way, "Restore purchases" (and the next visit to the
// screen) re-sends anything Play still holds. The server also acknowledges.
import { Platform } from "react-native";
import { apiRequest } from "./api";

export type PlusStatus = {
  enabled: boolean;
  productId: string;
  accountId: string;
  plus: { active: boolean; source: "play" | "granted" | null; expiresAt: string | null; autoRenewing: boolean };
  perks: { shows: number; episodesPerMonth: number };
};

export const PACKAGE_NAME = "com.needlesslyengineeredonlinenetwork.neon";

export const billingApi = {
  status: (token: string) => apiRequest<PlusStatus>(token, "/api/billing/status"),
  verify: (token: string, purchaseToken: string) =>
    apiRequest<PlusStatus>(token, "/api/billing/play/verify", { method: "POST", body: JSON.stringify({ purchaseToken }) }),
};

/** Play's subscription management page for NEON Glow (cancel, change card). */
export function manageUrl(productId: string): string {
  return `https://play.google.com/store/account/subscriptions?sku=${encodeURIComponent(productId)}&package=${PACKAGE_NAME}`;
}

// The slice of expo-iap we use, so tests can hand in a fake store.
type StoreOffer = { offerTokenAndroid?: string | null; basePlanIdAndroid?: string | null; id?: string; displayPrice?: string; offerTagsAndroid?: string[] | null };
export type StoreProduct = { id: string; displayPrice: string; title?: string; subscriptionOffers?: StoreOffer[] | null };
export type StorePurchase = { productId: string; purchaseToken?: string | null; purchaseState: string };
export type StoreError = { code?: string; message?: string };
export type Store = {
  initConnection: () => Promise<unknown>;
  fetchProducts: (req: { skus: string[]; type: "subs" }) => Promise<unknown>;
  requestPurchase: (req: unknown) => Promise<unknown>;
  finishTransaction: (req: { purchase: StorePurchase; isConsumable: boolean }) => Promise<unknown>;
  getAvailablePurchases: () => Promise<StorePurchase[]>;
  purchaseUpdatedListener: (cb: (p: StorePurchase) => void) => { remove: () => void };
  purchaseErrorListener: (cb: (e: StoreError) => void) => { remove: () => void };
};

/** expo-iap on Android; null elsewhere (web, iOS for now, tests). */
export function loadStore(): Store | null {
  if (Platform.OS !== "android") return null;
  try {
    // Loaded lazily so web builds and Expo Go never touch the native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-iap") as Store;
  } catch {
    return null;
  }
}

/**
 * The offer to buy: the plain base plan (no offer id) unless Play only lists
 * offers, then the first one. Play needs its offerToken in the request.
 */
export function pickOffer(product: StoreProduct): StoreOffer | null {
  const offers = (product.subscriptionOffers ?? []).filter((o) => o.offerTokenAndroid);
  if (offers.length === 0) return null;
  const freeTrial = offers.find((o) => (o.offerTagsAndroid ?? []).includes("free-trial"));
  return freeTrial ?? offers.find((o) => !o.id || o.id === o.basePlanIdAndroid) ?? offers[0];
}

export function subscriptionRequest(productId: string, offerToken: string, accountId: string) {
  return {
    type: "subs" as const,
    request: {
      google: {
        skus: [productId],
        subscriptionOffers: [{ sku: productId, offerToken }],
        // Echoed back by Play on the purchase; the server checks it matches you.
        obfuscatedAccountId: accountId,
      },
    },
  };
}

export async function loadProduct(store: Store, productId: string): Promise<StoreProduct | null> {
  await store.initConnection();
  const found = (await store.fetchProducts({ skus: [productId], type: "subs" })) as StoreProduct[] | null;
  return (found ?? []).find((p) => p.id === productId) ?? null;
}

export type BuyResult =
  | { kind: "active"; status: PlusStatus }
  | { kind: "pending" }
  | { kind: "cancelled" }
  | { kind: "error"; message: string };

/** Sends one Play purchase to the server, finishing it only once the server has it. */
export async function confirmPurchase(store: Store, token: string, purchase: StorePurchase): Promise<BuyResult> {
  if (purchase.purchaseState === "pending") return { kind: "pending" };
  if (!purchase.purchaseToken) return { kind: "error", message: "Google Play didn't send a purchase token." };
  const status = await billingApi.verify(token, purchase.purchaseToken);
  await store.finishTransaction({ purchase, isConsumable: false });
  return { kind: "active", status };
}

/** Opens Play's billing sheet and waits for its answer. */
export function buyPlus(store: Store, token: string, status: PlusStatus, product: StoreProduct): Promise<BuyResult> {
  const offer = pickOffer(product);
  if (!offer?.offerTokenAndroid) return Promise.resolve({ kind: "error", message: "NEON Glow isn't available in Google Play right now." });
  return new Promise<BuyResult>((resolve) => {
    let done = false;
    const finish = (r: BuyResult) => {
      if (done) return;
      done = true;
      ok.remove();
      bad.remove();
      resolve(r);
    };
    const ok = store.purchaseUpdatedListener((p) => {
      if (p.productId !== status.productId) return;
      confirmPurchase(store, token, p)
        .then(finish)
        .catch((e: unknown) => finish({ kind: "error", message: e instanceof Error ? e.message : "We couldn't confirm the purchase." }));
    });
    const bad = store.purchaseErrorListener((e) => {
      if (e.code === "user-cancelled") finish({ kind: "cancelled" });
      else finish({ kind: "error", message: e.message || "Google Play couldn't finish the purchase." });
    });
    store
      .requestPurchase(subscriptionRequest(status.productId, offer.offerTokenAndroid as string, status.accountId))
      .catch((e: unknown) => finish({ kind: "error", message: e instanceof Error ? e.message : "Google Play couldn't start the purchase." }));
  });
}

/** Re-sends every NEON Glow purchase Play still holds. Returns the newest status, or null if none. */
export async function restorePlus(store: Store, token: string, productId: string): Promise<PlusStatus | null> {
  await store.initConnection();
  const held = (await store.getAvailablePurchases()).filter((p) => p.productId === productId && p.purchaseState === "purchased");
  let latest: PlusStatus | null = null;
  for (const p of held) {
    const r = await confirmPurchase(store, token, p);
    if (r.kind === "active") latest = r.status;
  }
  return latest;
}
