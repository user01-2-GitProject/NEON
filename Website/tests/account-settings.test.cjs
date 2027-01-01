const { test, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

process.env.AUTH_SECRET = "0123456789abcdef0123456789abcdef";
process.env.OWNER_EMAILS = "owner@example.com";
process.env.STAFF_EMAILS = "";

// The real routes on the real schema; only the session, the inbox and cookies are stubbed.
let session = null;
let config;
let sent = [];
mock.module("next-auth", { defaultExport: (c) => { config = c; return { handlers: {}, auth: async () => session }; } });
mock.module("next/headers", { namedExports: { cookies: async () => ({ get: () => undefined, delete() {} }) } });
mock.module("../lib/email.ts", { namedExports: { plainMailer: async () => async (to, mail) => { sent.push({ to, ...mail }); }, signInCodeSender: async () => null } });

const { useDriver, sql, getSql } = require("../lib/db.ts");
const { createSqliteClient } = require("../lib/db-sqlite.ts");
require("../auth.ts");
const confirm = require("../app/api/me/confirm/route.ts");
const email = require("../app/api/me/email/route.ts");
const me = require("../app/api/me/route.ts");
const prefs = require("../app/api/me/preferences/route.ts");
const sessions = require("../app/api/me/sessions/route.ts");
const exporting = require("../app/api/me/export/route.ts");

const OLD = "old@example.com";
const NEW = "new@example.com";
let n = 0;
let ID;
const req = (method, body, headers = {}) => new Request("https://neon.test/api/me", { method, headers: { "content-type": "application/json", ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
const codeTo = (to) => sent.filter((m) => m.to === to).at(-1).subject.slice(0, 6);
const wrong = (code) => (code === "000000" ? "000001" : "000000");
const google = (address, sub) => config.callbacks.jwt({ token: {}, account: { provider: "google", providerAccountId: sub }, profile: { email: address, email_verified: true } });

beforeEach(async () => {
  useDriver(createSqliteClient(":memory:"));
  sent = [];
  ID = `user-${++n}`; // rate limits are per user
  await sql`insert into users (id, email, google_sub) values (${ID}, ${OLD}, 'g-1')`;
  session = { user: { id: ID, email: OLD } };
});

test("deleting the account on the website needs the emailed code", async () => {
  assert.equal((await me.DELETE(req("DELETE"))).status, 400);
  assert.equal((await confirm.POST(req("POST", { purpose: "delete" }))).status, 200);
  const code = codeTo(OLD);
  assert.equal((await me.DELETE(req("DELETE", { code: wrong(code) }))).status, 401);
  assert.equal((await sql`select id from users`).length, 1);
  assert.equal((await me.DELETE(req("DELETE", { code }))).status, 200);
  assert.equal((await sql`select id from users`).length, 0);
});

test("an email change needs both codes, and takes follows and the list along", async () => {
  await sql`insert into shows (id, title) values ('s', 'Show')`;
  await sql`insert into subscriptions (subscriber_email, show_id) values (${OLD}, 's')`;
  await sql`insert into email_list (email, status, source) values (${OLD}, 'on', 'settings')`;
  assert.equal((await confirm.POST(req("POST", { purpose: "email", email: NEW }))).status, 200);
  const [code, new_code] = [codeTo(OLD), codeTo(NEW)];
  assert.equal((await email.PUT(req("PUT", { email: NEW, code, new_code: wrong(new_code) }))).status, 401);
  assert.equal((await email.PUT(req("PUT", { email: "third@example.com", code, new_code }))).status, 401, "a code is only for the address it went to");
  // A wrong second code didn't use up the right first one.
  assert.equal((await email.PUT(req("PUT", { email: NEW, code, new_code }))).status, 200);
  assert.equal((await sql`select email from users where id = ${ID}`)[0].email, NEW);
  assert.equal((await sql`select subscriber_email from subscriptions`)[0].subscriber_email, NEW);
  assert.equal((await sql`select email from email_list`)[0].email, NEW);
  assert.match(sent.at(-1).subject, /was changed/);
  assert.equal(sent.at(-1).to, OLD);
});

test("a code for one thing can't be used for another, and five wrong tries burn it", async () => {
  const { sendAccountCode, spendAccountCodes } = require("../lib/account-codes.ts");
  const opts = { secret: "s", mail: async () => {}, genCode: () => "123456" };
  const target = { userId: ID, purpose: "email_old", email: OLD };
  assert.equal(await sendAccountCode(sql, target, opts), null);
  assert.equal((await spendAccountCodes(sql, [{ ...target, purpose: "delete", code: "123456" }], opts)).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await spendAccountCodes(sql, [{ ...target, code: "000000" }], opts)).status, 401);
  assert.equal((await spendAccountCodes(sql, [{ ...target, code: "123456" }], opts)).status, 401);
  assert.equal(await sendAccountCode(sql, target, opts), null);
  assert.equal(await spendAccountCodes(sql, [{ ...target, code: "123456" }], opts), null);
  assert.equal((await spendAccountCodes(sql, [{ ...target, code: "123456" }], opts)).status, 401, "works once");
  assert.equal((await spendAccountCodes(sql, [{ ...target, code: "123456" }], { ...opts, secret: "" })).status, 503);
});

test("the email can't move to an address in use, an owner's, or without a linked Google account", async () => {
  await sql`insert into users (id, email) values ('other', ${NEW})`;
  await confirm.POST(req("POST", { purpose: "email", email: NEW }));
  assert.equal((await email.PUT(req("PUT", { email: NEW, code: codeTo(OLD), new_code: codeTo(NEW) }))).status, 409);
  assert.equal((await sql`select email from users where id = ${ID}`)[0].email, OLD);
  assert.equal((await confirm.POST(req("POST", { purpose: "email", email: "owner@example.com" }))).status, 409);
  await sql`update users set google_sub = null where id = ${ID}`;
  assert.equal((await confirm.POST(req("POST", { purpose: "email", email: "free@example.com" }))).status, 409);
});

test("the same Google account opens the same NEON account after an email change", async () => {
  const { changeEmail } = require("../lib/account-settings.ts");
  assert.equal(await changeEmail(getSql(), ID, OLD, NEW), true);
  const token = await google(OLD, "g-1");
  assert.equal(token.sub, ID);
  assert.equal(token.email, NEW);
  assert.equal((await sql`select id from users`).length, 1);
  const { exchangeGoogleIdToken } = require("../lib/mobile-auth.ts");
  const app = await exchangeGoogleIdToken({ idToken: "x", allowedAudiences: ["a"], db: sql, verify: async () => ({ aud: "a", email: OLD, email_verified: true, sub: "g-1" }) });
  assert.equal(app.body.email, NEW);
  assert.equal((await sql`select id from users`).length, 1);
});

test("an account from before gets its Google id the next time they sign in", async () => {
  await sql`update users set google_sub = null where id = ${ID}`;
  assert.equal((await google(OLD, "g-9")).sub, ID);
  assert.equal((await sql`select google_sub from users where id = ${ID}`)[0].google_sub, "g-9");
});

test("logging out everywhere ends browsers and phones, old sign-ins included, but not agents' keys", async () => {
  await sql`insert into api_tokens (token_hash, label, scope, created_by) values ('a', ${"mobile:" + OLD}, 'read_write', ${ID}), ('b', 'agent:bot', 'read_only', ${ID})`;
  const token = await google(OLD, "g-1");
  const again = (t) => config.callbacks.jwt({ token: { ...t } });
  assert.equal((await again(token)).sub, ID);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await sessions.DELETE(req("DELETE"))).status, 200);
  assert.equal(await again(token), null);
  assert.equal(await again({ sub: ID, email: OLD }), null, "a sign-in from before this was built");
  const active = await sql`select label from api_tokens where revoked_at is null`;
  assert.deepEqual(active.map((t) => t.label), ["agent:bot"]);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await again(await google(OLD, "g-1"))).sub, ID);
});

test("preferences are saved, and off silences the phones until it is on again", async () => {
  const { storePushToken, POST } = require("../app/api/me/push-token/route.ts");
  const phone = { expo_push_token: "ExpoPushToken[abc]", device_id: "phone-1" };
  await storePushToken(sql, ID, { expoPushToken: phone.expo_push_token, deviceId: phone.device_id });
  const save = (body) => prefs.PATCH(req("PATCH", body));
  const saved = await save({ timezone: "America/Detroit", notifications: false });
  assert.match(saved.headers.get("set-cookie"), /neon_tz=America%2FDetroit/);
  assert.deepEqual(await saved.json(), { timezone: "America/Detroit", notifications: false });
  assert.ok((await sql`select revoked_at from push_tokens`)[0].revoked_at);
  assert.equal((await POST(req("POST", phone))).status, 409);
  await save({ notifications: true });
  assert.equal((await sql`select revoked_at from push_tokens`)[0].revoked_at, null);
  assert.equal((await save({ timezone: "Mars/Base" })).status, 400);
  assert.equal((await save({ timezone: "x; Domain=evil" })).status, 400);
  assert.deepEqual(await (await save({ timezone: null })).json(), { timezone: null, notifications: true });
});

test("the download has their own things, all of them, and no secrets", async () => {
  await sql`insert into users (id, email) values ('other', 'other@example.com')`;
  await sql`insert into shows (id, user_id, title) values ('mine', ${ID}, 'Mine'), ('theirs', 'other', 'Theirs')`;
  for (let i = 0; i < 60; i++) await sql`insert into episodes (id, show_id, title, script) values (${"e" + i}, 'mine', ${"Ep " + i}, 'words')`;
  await sql`insert into episodes (id, show_id, title) values ('x', 'theirs', 'Not yours')`;
  await sql`insert into api_tokens (token_hash, label, scope, created_by) values ('hash-secret', 'agent:bot', 'read_only', ${ID})`;
  await sql`insert into member_voice_keys (user_id, provider, sealed) values (${ID}, 'openai', 'sealed-secret')`;
  await sql`insert into user_avatars (user_id, content_type, data) values (${ID}, 'image/png', ${Buffer.from("pic")})`;
  const text = await (await exporting.GET(req("GET"))).text();
  const data = JSON.parse(text);
  assert.equal(data.account.email, OLD);
  assert.equal(new Set(data.episodes.map((e) => e.id)).size, 60);
  assert.equal(Buffer.from(data.photo.base64, "base64").toString(), "pic");
  assert.doesNotMatch(text, /Not yours|Theirs|hash-secret|sealed-secret|g-1/);
});

test("an app's key can't change the email, log everyone out or download", async () => {
  const { tokenHash } = require("../lib/api-tokens.ts");
  session = null;
  await sql`insert into api_tokens (token_hash, label, scope, created_by) values (${await tokenHash("npt_x")}, 'agent:bot', 'read_write', ${ID})`;
  const auth = { authorization: "Bearer npt_x" };
  for (const r of [confirm.POST(req("POST", { purpose: "delete" }, auth)), email.PUT(req("PUT", {}, auth)), sessions.DELETE(req("DELETE", null, auth)), exporting.GET(req("GET", null, auth))]) {
    assert.ok([401, 403].includes((await r).status));
  }
});

test("a picture someone took off stays off at the next Google sign-in", async () => {
  const { adoptGoogleAvatar } = require("../lib/google-avatar.ts");
  const avatar = require("../app/api/me/avatar/route.ts");
  await avatar.DELETE(req("DELETE"));
  const asked = mock.method(globalThis, "fetch", async () => new Response("", { status: 404 }));
  await adoptGoogleAvatar(ID, "https://lh3.googleusercontent.com/a/x=s96-c");
  assert.equal(asked.mock.callCount(), 0);
  asked.mock.restore();
});

test("Cancel my plan opens Stripe on cancelling; a cancelled plan just opens the page", async () => {
  const { openPortal } = require("../lib/stripe-billing.ts");
  const cfg = { secretKey: "sk_test_x", webhookSecret: "w", livemode: false };
  await sql`insert into stripe_customers (customer_id, user_id, livemode) values ('cus', ${ID}, 0)`;
  await sql`insert into stripe_subscriptions (subscription_id, user_id, customer_id, plan, status, livemode) values ('sub', ${ID}, 'cus', 'glow', 'active', 0)`;
  let body;
  const fetchFn = async (_u, init) => { body = new URLSearchParams(init.body); return Response.json({ url: "https://stripe.test" }); };
  const open = () => openPortal(sql, cfg, ID, "https://neon.test", { fetchFn }, { cancel: true, from: "settings" });
  await open();
  assert.equal(body.get("flow_data[subscription_cancel][subscription]"), "sub");
  assert.equal(body.get("return_url"), "https://neon.test/settings#billing");
  await sql`update stripe_subscriptions set ends_at = '2027-02-01T00:00:00Z'`;
  await open();
  assert.equal(body.get("flow_data[type]"), null);
});
