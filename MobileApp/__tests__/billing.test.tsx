import { render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

const secure: Record<string, string> = {};
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => secure[k] ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    secure[k] = v;
  }),
  deleteItemAsync: jest.fn(async (k: string) => {
    delete secure[k];
  }),
}));
jest.mock("expo-auth-session/providers/google", () => ({ useIdTokenAuthRequest: () => [null, null, jest.fn()] }));
jest.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: jest.fn(), openAuthSessionAsync: jest.fn(), openBrowserAsync: jest.fn() }));
jest.mock("expo-linking", () => ({ createURL: () => "neonpodcasts://auth", parse: () => ({ queryParams: {} }) }));
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: ReactNode }) => children,
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
  Stack: { Screen: () => null },
}));

import Plus from "../app/plus";
import { AuthProvider } from "../lib/auth";
import { buyPlus, manageUrl, pickOffer, restorePlus, subscriptionRequest, type PlusStatus, type Store, type StorePurchase } from "../lib/billing";
import { DEMO_TOKEN, resetDemo } from "../lib/demo";
import { ThemeProvider } from "../lib/theme-context";

const STATUS: PlusStatus = {
  enabled: true,
  productId: "neon_glow",
  accountId: "a".repeat(64),
  plus: { active: false, source: null, expiresAt: null, autoRenewing: false },
  perks: { shows: 10, episodesPerMonth: 20 },
};
const PRODUCT = {
  id: "neon_glow",
  displayPrice: "$4.99",
  subscriptionOffers: [{ id: "monthly", basePlanIdAndroid: "monthly", offerTokenAndroid: "offer-tok", displayPrice: "$4.99" }],
};

// A fake Play store: requestPurchase answers through the listeners like the real one.
function fakeStore(answer: (emit: { ok: (p: StorePurchase) => void; err: (e: { code?: string; message?: string }) => void }) => void) {
  let ok: ((p: StorePurchase) => void) | null = null;
  let err: ((e: { code?: string; message?: string }) => void) | null = null;
  const s = {
    initConnection: jest.fn(async () => true),
    fetchProducts: jest.fn(async () => [PRODUCT]),
    requestPurchase: jest.fn(async () => {
      setTimeout(() => answer({ ok: (p) => ok?.(p), err: (e) => err?.(e) }), 0);
      return null;
    }),
    finishTransaction: jest.fn(async () => true),
    getAvailablePurchases: jest.fn(async (): Promise<StorePurchase[]> => []),
    purchaseUpdatedListener: jest.fn((cb) => {
      ok = cb;
      return { remove: () => (ok = null) };
    }),
    purchaseErrorListener: jest.fn((cb) => {
      err = cb;
      return { remove: () => (err = null) };
    }),
  };
  return s as typeof s & Store;
}

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

function serverSays(status: PlusStatus, httpStatus = 200) {
  const calls: { url: string; body: unknown }[] = [];
  global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(httpStatus === 200 ? status : { error: "That purchase belongs to another NEON account." }), { status: httpStatus });
  }) as typeof fetch;
  return calls;
}

test("the purchase request carries the offer token and the account id", () => {
  expect(pickOffer(PRODUCT)?.offerTokenAndroid).toBe("offer-tok");
  expect(pickOffer({ id: "x", displayPrice: "", subscriptionOffers: [] })).toBeNull();
  const trial = { id: "trial", basePlanIdAndroid: "monthly", offerTokenAndroid: "trial-tok", offerTagsAndroid: ["free-trial"] };
  expect(pickOffer({ ...PRODUCT, subscriptionOffers: [...PRODUCT.subscriptionOffers, trial] })?.offerTokenAndroid).toBe("trial-tok");
  expect(subscriptionRequest("neon_glow", "offer-tok", "acct")).toEqual({
    type: "subs",
    request: { google: { skus: ["neon_glow"], subscriptionOffers: [{ sku: "neon_glow", offerToken: "offer-tok" }], obfuscatedAccountId: "acct" } },
  });
  expect(manageUrl("neon_glow")).toBe(
    "https://play.google.com/store/account/subscriptions?sku=neon_glow&package=com.needlesslyengineeredonlinenetwork.neon",
  );
});

test("a purchase is verified by the server before it's finished", async () => {
  const calls = serverSays({ ...STATUS, plus: { ...STATUS.plus, active: true, source: "play" } });
  const store = fakeStore(({ ok }) => ok({ productId: "neon_glow", purchaseToken: "tok-123", purchaseState: "purchased" }));
  const r = await buyPlus(store, "user-token", STATUS, PRODUCT);
  expect(r.kind).toBe("active");
  expect(calls[0].url).toMatch(/\/api\/billing\/play\/verify$/);
  expect(calls[0].body).toEqual({ purchaseToken: "tok-123" });
  expect(store.finishTransaction).toHaveBeenCalledWith({ purchase: expect.objectContaining({ purchaseToken: "tok-123" }), isConsumable: false });
});

test("if the server refuses, the transaction is left unfinished", async () => {
  serverSays(STATUS, 409);
  const store = fakeStore(({ ok }) => ok({ productId: "neon_glow", purchaseToken: "tok-123", purchaseState: "purchased" }));
  const r = await buyPlus(store, "user-token", STATUS, PRODUCT);
  expect(r).toEqual({ kind: "error", message: "That purchase belongs to another NEON account." });
  expect(store.finishTransaction).not.toHaveBeenCalled();
});

test("cancel and pending are reported, not errors", async () => {
  serverSays(STATUS);
  let store = fakeStore(({ err }) => err({ code: "user-cancelled" }));
  expect(await buyPlus(store, "t", STATUS, PRODUCT)).toEqual({ kind: "cancelled" });
  store = fakeStore(({ ok }) => ok({ productId: "neon_glow", purchaseToken: "tok", purchaseState: "pending" }));
  expect(await buyPlus(store, "t", STATUS, PRODUCT)).toEqual({ kind: "pending" });
  expect(store.finishTransaction).not.toHaveBeenCalled();
});

test("restore re-sends only NEON Glow purchases that went through", async () => {
  const calls = serverSays({ ...STATUS, plus: { ...STATUS.plus, active: true, source: "play" } });
  const store = fakeStore(() => {});
  store.getAvailablePurchases.mockResolvedValue([
    { productId: "neon_glow", purchaseToken: "a-token", purchaseState: "purchased" },
    { productId: "neon_glow", purchaseToken: "p-token", purchaseState: "pending" },
    { productId: "other", purchaseToken: "o-token", purchaseState: "purchased" },
  ]);
  const s = await restorePlus(store, "t", "neon_glow");
  expect(s?.plus.active).toBe(true);
  expect(calls.map((c) => c.body)).toEqual([{ purchaseToken: "a-token" }]);
});

test("the Plus screen lists the perks and keeps purchases off in preview mode", async () => {
  for (const k of Object.keys(secure)) delete secure[k];
  secure.neon_api_token = DEMO_TOKEN;
  resetDemo();
  await render(
    <ThemeProvider>
      <AuthProvider>
        <Plus />
      </AuthProvider>
    </ThemeProvider>,
  );
  expect(await screen.findByText("• Up to 10 shows of your own")).toBeTruthy();
  expect(screen.getByText("• Up to 20 new episodes a month")).toBeTruthy();
  expect(screen.getByText(/Purchases are off in preview mode/)).toBeTruthy();
  expect(screen.queryByLabelText("Subscribe to NEON Glow")).toBeNull();
});
