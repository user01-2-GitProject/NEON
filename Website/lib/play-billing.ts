// NEON Glow through Google Play Billing.
// (The subscription is sold as "NEON Glow"; code and settings keep the older internal name "plus".)
//
// The app buys the subscription with Play's billing sheet, then hands the
// purchase token to POST /api/billing/play/verify. We never trust the app's
// word for it: the token is checked with the Google Play Developer API
// (purchases.subscriptionsv2), bound to the caller, acknowledged, and the
// caller's users.is_subscriber flag follows the result. Play's Real-time
// Developer Notifications (POST /api/billing/play/rtdn) keep it current on
// renewals, cancellations, refunds and expiry; the hourly cron sweeps any
// row whose expiry passed without a notification.
//
// Nothing here runs until PLAY_SERVICE_ACCOUNT_JSON is set as a Worker secret.

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
type FetchFn = typeof fetch;

export const PACKAGE_NAME = "com.needlesslyengineeredonlinenetwork.neon";
export const DEFAULT_PLUS_PRODUCT_ID = "neon_glow";

export type PlayConfig = {
  packageName: string;
  productId: string;
  clientEmail: string;
  privateKey: string;
};

type Env = Record<string, string | undefined>;

/** Play settings from Worker secrets, or null when billing isn't set up here. */
export function playConfig(env: Env = process.env): PlayConfig | null {
  const raw = env.PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as { client_email?: unknown; private_key?: unknown };
    if (typeof sa.client_email !== "string" || typeof sa.private_key !== "string") return null;
    return {
      packageName: env.PLAY_PACKAGE_NAME || PACKAGE_NAME,
      productId: env.PLAY_PLUS_PRODUCT_ID || DEFAULT_PLUS_PRODUCT_ID,
      clientEmail: sa.client_email,
      privateKey: sa.private_key,
    };
  } catch {
    return null;
  }
}

/** Whether the app should offer NEON Glow: Play is configured and not switched off. */
export function billingEnabled(env: Env = process.env): boolean {
  return env.PLAY_BILLING_ENABLED === "1" && playConfig(env) !== null;
}

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The account id the app passes to Play as obfuscatedAccountId. Play echoes it
 * back on the purchase, which is how we know a token was bought from this
 * NEON account. A hash, so Google never sees the user id itself (64 chars max).
 */
export async function obfuscatedAccountId(userId: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`neon-plus:${userId}`)));
}

function b64url(input: ArrayBuffer | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

let cachedToken: { key: string; token: string; expiresAt: number } | null = null;

/** Exported for tests. */
export function resetTokenCache(): void {
  cachedToken = null;
}

/** OAuth access token for the Android Publisher API, from the service account (JWT bearer grant). */
export async function accessToken(cfg: PlayConfig, fetchFn: FetchFn = fetch, now: () => number = Date.now): Promise<string> {
  const nowMs = now();
  if (cachedToken && cachedToken.key === cfg.clientEmail && cachedToken.expiresAt - 60_000 > nowMs) return cachedToken.token;
  const iat = Math.floor(nowMs / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: cfg.clientEmail,
      scope: "https://www.googleapis.com/auth/androidpublisher",
      aud: "https://oauth2.googleapis.com/token",
      iat,
      exp: iat + 3600,
    }),
  );
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(cfg.privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${b64url(sig)}`,
    }).toString(),
  });
  if (!res.ok) throw new PlayApiError(`Google sign-in for Play failed (${res.status})`, res.status);
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new PlayApiError("Google sign-in for Play returned no token", 502);
  cachedToken = { key: cfg.clientEmail, token: body.access_token, expiresAt: nowMs + (body.expires_in ?? 3600) * 1000 };
  return body.access_token;
}

export class PlayApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** The fields of SubscriptionPurchaseV2 we use. */
export type PlaySubscription = {
  subscriptionState?: string;
  acknowledgementState?: string;
  linkedPurchaseToken?: string;
  testPurchase?: object;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  lineItems?: { productId?: string; expiryTime?: string; autoRenewingPlan?: { autoRenewEnabled?: boolean } }[];
};

const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";

export async function fetchSubscription(cfg: PlayConfig, purchaseToken: string, fetchFn: FetchFn = fetch): Promise<PlaySubscription> {
  const token = await accessToken(cfg, fetchFn);
  const res = await fetchFn(
    `${API}/${encodeURIComponent(cfg.packageName)}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (res.status === 404 || res.status === 400 || res.status === 410) throw new PlayApiError("Google Play doesn't know that purchase.", 400);
  if (!res.ok) throw new PlayApiError(`Google Play check failed (${res.status})`, 502);
  return (await res.json()) as PlaySubscription;
}

export async function acknowledgeSubscription(cfg: PlayConfig, productId: string, purchaseToken: string, fetchFn: FetchFn = fetch): Promise<void> {
  const token = await accessToken(cfg, fetchFn);
  const res = await fetchFn(
    `${API}/${encodeURIComponent(cfg.packageName)}/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
    { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" },
  );
  if (!res.ok) throw new PlayApiError(`Google Play acknowledge failed (${res.status})`, 502);
}

// States in which the buyer has paid for the current period. CANCELED means
// "won't renew" and still has access until expiryTime; ON_HOLD, PAUSED,
// EXPIRED and PENDING don't.
const LIVE_STATES = new Set(["SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", "SUBSCRIPTION_STATE_CANCELED"]);

export type Entitlement = {
  active: boolean;
  state: string;
  productId: string | null;
  expiresAt: string | null;
  autoRenewing: boolean;
  testPurchase: boolean;
  accountId: string | null;
  linkedPurchaseToken: string | null;
  needsAck: boolean;
};

/** What a Play subscription grants right now. Only line items for our product count. */
export function entitlementOf(sub: PlaySubscription, productId: string, now: Date = new Date()): Entitlement {
  const items = (sub.lineItems ?? []).filter((li) => li.productId === productId);
  const latest = items.sort((a, b) => Date.parse(b.expiryTime ?? "") - Date.parse(a.expiryTime ?? ""))[0];
  const state = sub.subscriptionState ?? "SUBSCRIPTION_STATE_UNSPECIFIED";
  const expiresAt = latest?.expiryTime ?? null;
  const unexpired = expiresAt !== null && Date.parse(expiresAt) > now.getTime();
  return {
    active: Boolean(latest) && LIVE_STATES.has(state) && unexpired,
    state,
    productId: latest?.productId ?? null,
    expiresAt,
    autoRenewing: latest?.autoRenewingPlan?.autoRenewEnabled === true,
    testPurchase: sub.testPurchase !== undefined,
    accountId: sub.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null,
    linkedPurchaseToken: sub.linkedPurchaseToken ?? null,
    needsAck: sub.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING",
  };
}

export class BillingError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Sets users.is_subscriber from the user's Play rows. Returns whether Plus is live. */
export async function refreshUserPlus(db: SqlFn, userId: string): Promise<boolean> {
  const live = (await db`
    select 1 as ok from play_subscriptions
    where user_id = ${userId}
      and state in ('SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED')
      and expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')
    limit 1
  `) as unknown[];
  if (live.length > 0) {
    await db`update users set is_subscriber = 1, plus_source = 'play' where id = ${userId}`;
    return true;
  }
  // Only clear a flag Play set; a hand-granted subscriber keeps theirs.
  await db`update users set is_subscriber = 0, plus_source = null where id = ${userId} and plus_source = 'play'`;
  return false;
}

export type SyncDeps = { fetchFn?: FetchFn; now?: Date };

/**
 * Checks a purchase token with Google and records it.
 * With `userId` (the app's verify call) the token is bound to that user, after
 * checking Play's obfuscatedAccountId matches. Without it (a notification),
 * the token's existing owner is used; unknown tokens are ignored.
 */
export async function syncPurchase(
  db: SqlFn,
  cfg: PlayConfig,
  purchaseToken: string,
  userId: string | null,
  deps: SyncDeps = {},
): Promise<{ userId: string | null; entitlement: Entitlement | null }> {
  const fetchFn = deps.fetchFn ?? fetch;
  const sub = await fetchSubscription(cfg, purchaseToken, fetchFn);
  const ent = entitlementOf(sub, cfg.productId, deps.now);
  if (!ent.productId) {
    if (userId) throw new BillingError("That purchase isn't NEON Glow.", 400);
    return { userId: null, entitlement: null };
  }

  const bound = (await db`select user_id from play_subscriptions where purchase_token = ${purchaseToken} limit 1`) as { user_id: string }[];
  let owner = bound[0]?.user_id ?? null;
  if (userId) {
    if (owner && owner !== userId) throw new BillingError("That purchase belongs to another NEON account.", 409);
    if (ent.accountId && ent.accountId !== (await obfuscatedAccountId(userId))) {
      throw new BillingError("That purchase was made from another NEON account.", 409);
    }
    owner = userId;
  } else if (!owner && ent.linkedPurchaseToken) {
    // A resubscribe or plan change: the new token inherits the old one's owner.
    const prev = (await db`select user_id from play_subscriptions where purchase_token = ${ent.linkedPurchaseToken} limit 1`) as { user_id: string }[];
    owner = prev[0]?.user_id ?? null;
  }
  if (!owner) return { userId: null, entitlement: ent };

  await db`
    insert into play_subscriptions (purchase_token, user_id, product_id, state, expires_at, auto_renewing, test_purchase, linked_purchase_token)
    values (${purchaseToken}, ${owner}, ${ent.productId}, ${ent.state}, ${ent.expiresAt}, ${ent.autoRenewing ? 1 : 0}, ${ent.testPurchase ? 1 : 0}, ${ent.linkedPurchaseToken})
    on conflict (purchase_token) do update set
      state = excluded.state, expires_at = excluded.expires_at, auto_renewing = excluded.auto_renewing,
      linked_purchase_token = excluded.linked_purchase_token, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  `;
  if (ent.linkedPurchaseToken) {
    await db`update play_subscriptions set state = 'SUPERSEDED', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where purchase_token = ${ent.linkedPurchaseToken}`;
  }
  // Unacknowledged purchases are refunded by Google after 3 days.
  if (ent.active && ent.needsAck) await acknowledgeSubscription(cfg, ent.productId, purchaseToken, fetchFn);
  await refreshUserPlus(db, owner);
  return { userId: owner, entitlement: ent };
}

/** Hourly: clear Plus for users whose last Play period ended without a notification reaching us. */
export async function sweepLapsedPlus(db: SqlFn): Promise<number> {
  const rows = (await db`
    update users set is_subscriber = 0, plus_source = null
    where plus_source = 'play'
      and not exists (
        select 1 from play_subscriptions p
        where p.user_id = users.id
          and p.state in ('SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED')
          and p.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')
      )
    returning id
  `) as unknown[];
  return rows.length;
}

export type PlusStatus = {
  enabled: boolean;
  productId: string;
  accountId: string;
  plus: { active: boolean; source: "play" | "granted" | null; expiresAt: string | null; autoRenewing: boolean };
  perks: { shows: number; episodesPerDay: number };
};

/** What the app's NEON Glow screen shows. */
export async function plusStatus(db: SqlFn, userId: string, perks: PlusStatus["perks"], env: Env = process.env): Promise<PlusStatus> {
  const [users, subs] = (await Promise.all([
    db`select is_subscriber, plus_source from users where id = ${userId} limit 1`,
    db`
      select expires_at, auto_renewing from play_subscriptions
      where user_id = ${userId} and state <> 'SUPERSEDED'
      order by expires_at desc limit 1
    `,
  ])) as [{ is_subscriber: unknown; plus_source: string | null }[], { expires_at: string | null; auto_renewing: unknown }[]];
  const u = users[0];
  const active = Boolean(Number(u?.is_subscriber ?? 0)) || u?.is_subscriber === true;
  const sub = subs[0];
  return {
    enabled: billingEnabled(env),
    productId: env.PLAY_PLUS_PRODUCT_ID || DEFAULT_PLUS_PRODUCT_ID,
    accountId: await obfuscatedAccountId(userId),
    plus: {
      active,
      source: active ? (u?.plus_source === "play" ? "play" : "granted") : null,
      expiresAt: active && u?.plus_source === "play" ? sub?.expires_at ?? null : null,
      autoRenewing: Boolean(Number(sub?.auto_renewing ?? 0)) || sub?.auto_renewing === true,
    },
    perks,
  };
}

/** Pulls the purchase token out of a Pub/Sub push body. Null for test pings or other kinds. */
export function parseRtdn(body: unknown): { purchaseToken: string; packageName: string } | null {
  const data = (body as { message?: { data?: unknown } } | null)?.message?.data;
  if (typeof data !== "string") return null;
  let decoded: unknown;
  try {
    decoded = JSON.parse(atob(data));
  } catch {
    return null;
  }
  const n = decoded as { packageName?: unknown; subscriptionNotification?: { purchaseToken?: unknown } };
  const token = n?.subscriptionNotification?.purchaseToken;
  if (typeof token !== "string" || typeof n.packageName !== "string") return null;
  return { purchaseToken: token, packageName: n.packageName };
}

/** Constant-time compare for the RTDN shared secret. */
export function sameSecret(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
