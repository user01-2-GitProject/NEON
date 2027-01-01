// App sign-in against a real SQLite copy of the D1 schema: browser sign-in
// codes with PKCE, email codes, sign-out revoke, and the Workers rate limiter.
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

let sql;
beforeEach(async () => {
  const { useDriver, sql: tag } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  sql = tag;
});

const VERIFIER = "v".repeat(20) + "-abcdefghijklmnopqrstuvwxyz_0123"; // 52 chars, PKCE alphabet
const SECRET = "test-secret";

async function userId(email) {
  const rows = await sql`insert into users (email, role) values (${email}, 'member') returning id`;
  return rows[0].id;
}

test("pkceChallenge is base64url(sha256(verifier)) with no padding", async () => {
  const { pkceChallenge } = await import("../lib/app-sign-in.ts");
  const v = "dBjftJeZ4CVP-mJ92K27uTL1HdBdj4rjqbrgnDO1W-M";
  const expected = require("node:crypto").createHash("sha256").update(v).digest("base64url");
  assert.equal(await pkceChallenge(v), expected);
  assert.equal(expected, "T70QPvgv8WU_6KiexoHFf1iSZ-moJSl2knevR-YHZ-c");
});

test("connect code + correct verifier yields a working token, once", async () => {
  const { createConnectCode, exchangeConnectCode, pkceChallenge } = await import("../lib/app-sign-in.ts");
  const id = await userId("a@example.com");
  const code = await createConnectCode(sql, id, "a@example.com", await pkceChallenge(VERIFIER));
  assert.match(code, /^nac_[0-9a-f]{64}$/);
  const ok = await exchangeConnectCode(sql, { code, verifier: VERIFIER });
  assert.equal(ok.status, 200);
  assert.match(ok.body.token, /^npt_[0-9a-f]{64}$/);
  assert.equal(ok.body.email, "a@example.com");
  const tokens = await sql`select label, scope, created_by from api_tokens`;
  assert.deepEqual(tokens.map((t) => [t.label, t.scope, t.created_by]), [["mobile:a@example.com", "read_write", id]]);
  // Replay is refused.
  assert.equal((await exchangeConnectCode(sql, { code, verifier: VERIFIER })).status, 401);
});

test("an intercepted connect code is useless without the app's verifier, and gets burned", async () => {
  const { createConnectCode, exchangeConnectCode, pkceChallenge } = await import("../lib/app-sign-in.ts");
  const id = await userId("b@example.com");
  const code = await createConnectCode(sql, id, "b@example.com", await pkceChallenge(VERIFIER));
  const stolen = await exchangeConnectCode(sql, { code, verifier: "x".repeat(43) });
  assert.equal(stolen.status, 401);
  assert.equal(stolen.body.token, undefined);
  // The real app can't use it afterwards either: single use.
  assert.equal((await exchangeConnectCode(sql, { code, verifier: VERIFIER })).status, 401);
  assert.equal((await sql`select count(*) as n from api_tokens`)[0].n, 0);
});

test("expired connect codes are refused", async () => {
  const { createConnectCode, exchangeConnectCode, pkceChallenge } = await import("../lib/app-sign-in.ts");
  const id = await userId("c@example.com");
  const t0 = Date.parse("2026-12-07T12:00:00Z");
  const code = await createConnectCode(sql, id, "c@example.com", await pkceChallenge(VERIFIER), () => t0);
  const late = await exchangeConnectCode(sql, { code, verifier: VERIFIER }, { now: () => t0 + 5 * 60_000 + 1 });
  assert.equal(late.status, 401);
});

test("malformed exchange input is a 400", async () => {
  const { exchangeConnectCode } = await import("../lib/app-sign-in.ts");
  assert.equal((await exchangeConnectCode(sql, { code: "npt_" + "0".repeat(64), verifier: VERIFIER })).status, 400);
  assert.equal((await exchangeConnectCode(sql, { code: "nac_" + "0".repeat(64), verifier: "short" })).status, 400);
});

test("email code sign-in creates the account and mints a token", async () => {
  const { requestEmailCode, verifyEmailCode } = await import("../lib/app-sign-in.ts");
  const sent = [];
  const send = async (to, code) => sent.push({ to, code });
  const start = await requestEmailCode(sql, "  New@Example.com ", { send, secret: SECRET, genCode: () => "123456" });
  assert.equal(start.status, 200);
  assert.deepEqual(sent, [{ to: "new@example.com", code: "123456" }]);
  // The code is not stored in plain text.
  const stored = await sql`select code_hash from email_login_codes`;
  assert.notEqual(stored[0].code_hash, "123456");
  assert.equal(stored[0].code_hash.length, 64);

  const ok = await verifyEmailCode(sql, { email: "new@example.com", code: "123456" }, { secret: SECRET });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.role, "member");
  const users = await sql`select email from users`;
  assert.deepEqual(users.map((u) => u.email), ["new@example.com"]);
  // Single use.
  assert.equal((await verifyEmailCode(sql, { email: "new@example.com", code: "123456" }, { secret: SECRET })).status, 401);
});

test("an existing allowlisted user signing in by email keeps their role", async (t) => {
  const old = process.env.OWNER_EMAILS;
  process.env.OWNER_EMAILS = "boss@example.com";
  t.after(() => { if (old === undefined) delete process.env.OWNER_EMAILS; else process.env.OWNER_EMAILS = old; });
  const { requestEmailCode, verifyEmailCode } = await import("../lib/app-sign-in.ts");
  await sql`insert into users (email, role) values ('boss@example.com', 'owner')`;
  await requestEmailCode(sql, "boss@example.com", { send: async () => {}, secret: SECRET, genCode: () => "000111" });
  const ok = await verifyEmailCode(sql, { email: "boss@example.com", code: "000111" }, { secret: SECRET });
  assert.equal(ok.body.role, "owner");
  assert.equal((await sql`select count(*) as n from users`)[0].n, 1);
});

test("five wrong codes burn the code, so guessing can't win", async () => {
  const { requestEmailCode, verifyEmailCode } = await import("../lib/app-sign-in.ts");
  await requestEmailCode(sql, "g@example.com", { send: async () => {}, secret: SECRET, genCode: () => "424242" });
  for (let i = 0; i < 5; i++) {
    const r = await verifyEmailCode(sql, { email: "g@example.com", code: String(100000 + i) }, { secret: SECRET });
    assert.equal(r.status, 401);
  }
  // Even the right code is refused now.
  const r = await verifyEmailCode(sql, { email: "g@example.com", code: "424242" }, { secret: SECRET });
  assert.equal(r.status, 401);
  assert.equal((await sql`select count(*) as n from api_tokens`)[0].n, 0);
});

test("a code from a different secret or another address doesn't work", async () => {
  const { requestEmailCode, verifyEmailCode } = await import("../lib/app-sign-in.ts");
  await requestEmailCode(sql, "h@example.com", { send: async () => {}, secret: SECRET, genCode: () => "555555" });
  assert.equal((await verifyEmailCode(sql, { email: "h@example.com", code: "555555" }, { secret: "other" })).status, 401);
  assert.equal((await verifyEmailCode(sql, { email: "other@example.com", code: "555555" }, { secret: SECRET })).status, 401);
});

test("email codes expire after 10 minutes and a new code replaces the old one", async () => {
  const { requestEmailCode, verifyEmailCode } = await import("../lib/app-sign-in.ts");
  const t0 = Date.parse("2026-12-07T12:00:00Z");
  await requestEmailCode(sql, "e@example.com", { send: async () => {}, secret: SECRET, genCode: () => "111111", now: () => t0 });
  assert.equal((await verifyEmailCode(sql, { email: "e@example.com", code: "111111" }, { secret: SECRET, now: () => t0 + 10 * 60_000 + 1 })).status, 401);
  await requestEmailCode(sql, "e@example.com", { send: async () => {}, secret: SECRET, genCode: () => "222222", now: () => t0 + 60_000 });
  await requestEmailCode(sql, "e@example.com", { send: async () => {}, secret: SECRET, genCode: () => "333333", now: () => t0 + 120_000 });
  assert.equal((await verifyEmailCode(sql, { email: "e@example.com", code: "222222" }, { secret: SECRET, now: () => t0 + 130_000 })).status, 401);
  assert.equal((await verifyEmailCode(sql, { email: "e@example.com", code: "333333" }, { secret: SECRET, now: () => t0 + 130_000 })).status, 200);
});

test("at most 5 codes per address per hour, counted in the database", async () => {
  const { requestEmailCode } = await import("../lib/app-sign-in.ts");
  const t0 = Date.parse("2026-12-07T12:00:00Z");
  for (let i = 0; i < 5; i++) {
    const r = await requestEmailCode(sql, "f@example.com", { send: async () => {}, secret: SECRET, now: () => t0 + i * 1000 });
    assert.equal(r.status, 200);
  }
  const sixth = await requestEmailCode(sql, "f@example.com", { send: async () => {}, secret: SECRET, now: () => t0 + 6000 });
  assert.equal(sixth.status, 429);
  const later = await requestEmailCode(sql, "f@example.com", { send: async () => {}, secret: SECRET, now: () => t0 + 3_600_000 + 6000 });
  assert.equal(later.status, 200);
});

test("email sign-in reports clearly when email isn't set up, or the address is bad", async () => {
  const { requestEmailCode } = await import("../lib/app-sign-in.ts");
  assert.equal((await requestEmailCode(sql, "x@example.com", { send: null, secret: SECRET })).status, 503);
  assert.equal((await requestEmailCode(sql, "not-an-email", { send: async () => {}, secret: SECRET })).status, 400);
  const failing = await requestEmailCode(sql, "x@example.com", { send: async () => { throw new Error("down"); }, secret: SECRET });
  assert.equal(failing.status, 502);
});

test("sign-out revokes the presented token and the middleware query stops accepting it", async () => {
  const { mintAppToken, revokeBearerToken } = await import("../lib/app-sign-in.ts");
  const { tokenHash } = await import("../lib/api-tokens.ts");
  const minted = await mintAppToken(sql, "s@example.com");
  assert.equal(await revokeBearerToken(sql, minted.token), true);
  const live = await sql`select id from api_tokens where token_hash = ${await tokenHash(minted.token)} and revoked_at is null`;
  assert.equal(live.length, 0);
  assert.equal(await revokeBearerToken(sql, minted.token), false, "second sign-out is a no-op");
});

test("deleting the account removes its tokens, connect codes and email codes", async () => {
  const { mintAppToken, createConnectCode, requestEmailCode, pkceChallenge } = await import("../lib/app-sign-in.ts");
  const { deleteAccount } = await import("../lib/account.ts");
  const minted = await mintAppToken(sql, "d@example.com");
  await createConnectCode(sql, minted.userId, "d@example.com", await pkceChallenge(VERIFIER));
  await requestEmailCode(sql, "d@example.com", { send: async () => {}, secret: SECRET });
  await deleteAccount(sql, minted.userId, "d@example.com");
  for (const table of ["users", "api_tokens", "app_connect_codes", "email_login_codes"]) {
    assert.equal((await sql.query(`select count(*) as n from ${table}`))[0].n, 0, table);
  }
});

test("purgeExpiredSignInCodes drops day-old codes only", async () => {
  const { createConnectCode, purgeExpiredSignInCodes, pkceChallenge } = await import("../lib/app-sign-in.ts");
  const id = await userId("p@example.com");
  const t0 = Date.parse("2026-12-01T00:00:00Z");
  await createConnectCode(sql, id, "p@example.com", await pkceChallenge(VERIFIER), () => t0);
  await createConnectCode(sql, id, "p@example.com", await pkceChallenge(VERIFIER), () => t0 + 2 * 86_400_000);
  await purgeExpiredSignInCodes(sql, () => t0 + 2 * 86_400_000);
  assert.equal((await sql`select count(*) as n from app_connect_codes`)[0].n, 1);
});

test("randomSixDigits is always six digits", async () => {
  const { randomSixDigits } = await import("../lib/app-sign-in.ts");
  for (let i = 0; i < 200; i++) assert.match(randomSixDigits(), /^\d{6}$/);
});

test("signInCodeSender is null without the EMAIL binding, and sends from the NEON address with it", async () => {
  const { signInCodeSender, DEFAULT_FROM } = await import("../lib/email.ts");
  assert.equal(await signInCodeSender({}, async () => null), null);
  const sent = [];
  const send = await signInCodeSender({}, async () => ({ send: async (m) => { sent.push(m); } }));
  await send("a@example.com", "123456");
  assert.equal(sent[0].to, "a@example.com");
  assert.deepEqual(sent[0].from, { email: DEFAULT_FROM, name: "NEON" });
  assert.match(sent[0].subject, /123456/);
  assert.match(sent[0].text, /123456/);
});
