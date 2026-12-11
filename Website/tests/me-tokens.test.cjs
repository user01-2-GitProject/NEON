const { test } = require("node:test");
const assert = require("node:assert/strict");

function fakeSql(rows = []) {
  const calls = [];
  const fn = async (strings, ...values) => {
    calls.push({ text: strings.join("?"), values });
    return rows;
  };
  fn.calls = calls;
  fn.transaction = async (cb) => { const out = []; for (const q of cb((s, ...v) => ({ s, v }))) out.push(await fn(q.s, ...q.v)); return out; };
  return fn;
}

const USER = "11111111-1111-1111-1111-111111111111";
const TOKEN = "22222222-2222-2222-2222-222222222222";

test("listMyTokens is always scoped to the caller's id", async () => {
  const { listMyTokens } = await import("../lib/me-tokens.ts");
  const db = fakeSql([{ id: TOKEN, label: "mobile", scope: "read_write" }]);
  await listMyTokens(db, USER);
  assert.match(db.calls[0].text, /from api_tokens/);
  assert.match(db.calls[0].text, /where created_by =/);
  assert.deepEqual(db.calls[0].values, [USER]);
});

test("revokeMyToken sets revoked_at and is scoped to id + caller", async () => {
  const { revokeMyToken } = await import("../lib/me-tokens.ts");
  const hit = fakeSql([{ id: TOKEN }]);
  assert.equal(await revokeMyToken(hit, USER, TOKEN), true);
  assert.match(hit.calls[0].text, /update api_tokens set revoked_at = strftime\('%Y-%m-%dT%H:%M:%fZ','now'\)/);
  assert.match(hit.calls[0].text, /created_by =/);
  assert.match(hit.calls[0].text, /revoked_at is null/);
  // id first, then caller id — both bound, so one user can never revoke another's token
  assert.deepEqual(hit.calls[0].values, [TOKEN, USER]);

  const miss = fakeSql([]); // not mine / already revoked
  assert.equal(await revokeMyToken(miss, USER, TOKEN), false);
});

test("revokeAllMyTokens revokes only the caller's active tokens and counts them", async () => {
  const { revokeAllMyTokens } = await import("../lib/me-tokens.ts");
  const db = fakeSql([{ id: "a" }, { id: "b" }]);
  assert.equal(await revokeAllMyTokens(db, USER), 2);
  assert.match(db.calls[0].text, /update api_tokens set revoked_at = strftime\('%Y-%m-%dT%H:%M:%fZ','now'\)/);
  assert.match(db.calls[0].text, /created_by =/);
  assert.match(db.calls[0].text, /revoked_at is null/);
  assert.deepEqual(db.calls[0].values, [USER]);
});

test("browser sign-in only hands codes to the NEON app scheme in production", async () => {
  const { allowedAppRedirect, withParam } = await import("../lib/me-tokens.ts");
  const prod = {};
  assert.equal(allowedAppRedirect("neonpodcasts://auth", prod), "neonpodcasts://auth");
  // The phishing hole: an exp:// link can point at anyone's dev server.
  assert.equal(allowedAppRedirect("exp://attacker.example:8081/--/auth", prod), null);
  assert.equal(allowedAppRedirect("exp://192.168.1.5:8081/--/auth", prod), null);
  assert.equal(allowedAppRedirect("exps://u.expo.dev/--/auth", prod), null);
  assert.equal(allowedAppRedirect("neonpodcasts://user:pw@auth", prod), null);
  assert.equal(allowedAppRedirect("https://evil.example/steal", prod), null);
  assert.equal(allowedAppRedirect("javascript:alert(1)", prod), null);
  assert.equal(allowedAppRedirect(undefined, prod), null);
  assert.equal(allowedAppRedirect("not a url", prod), null);
  assert.match(withParam("neonpodcasts://auth", "code", "nac_abc"), /^neonpodcasts:\/\/auth\?code=nac_abc$/);
});

test("Expo Go redirects work only with the dev flag and only to private-network hosts", async () => {
  const { allowedAppRedirect } = await import("../lib/me-tokens.ts");
  const dev = { ALLOW_EXPO_GO_SIGN_IN: "1" };
  assert.equal(allowedAppRedirect("exp://192.168.1.5:8081/--/auth", dev), "exp://192.168.1.5:8081/--/auth");
  assert.equal(allowedAppRedirect("exp://10.0.0.2:8081/--/auth", dev), "exp://10.0.0.2:8081/--/auth");
  assert.equal(allowedAppRedirect("exp://localhost:8081/--/auth", dev), "exp://localhost:8081/--/auth");
  assert.equal(allowedAppRedirect("exp://attacker.example:8081/--/auth", dev), null);
  assert.equal(allowedAppRedirect("exp://8.8.8.8:8081/--/auth", dev), null);
  assert.equal(allowedAppRedirect("exp://172.32.0.1:8081/--/auth", dev), null);
});

test("device token is minted for the caller as read_write", async () => {
  const { createMyDeviceToken } = await import("../lib/me-tokens.ts");
  const db = fakeSql();
  await createMyDeviceToken(db, USER, "a@x.com", "hash");
  assert.deepEqual(db.calls[0].values, ["hash", "mobile:a@x.com", "read_write", USER]);
});

test("agent token is caller-scoped, labeled, and stores the token hash", async () => {
  const { createAgentToken } = await import("../lib/me-tokens.ts");
  const { tokenHash } = await import("../lib/api-tokens.ts");
  const db = fakeSql([{ id: TOKEN, label: "agent:research", scope: "read_only" }]);
  const raw = "npt_" + "a".repeat(64);

  const created = await createAgentToken(db, USER, "research", "read_only", () => raw);

  assert.deepEqual(created, { id: TOKEN, label: "agent:research", scope: "read_only", token: raw });
  assert.deepEqual(db.calls[0].values, [await tokenHash(raw), "agent:research", "read_only", USER]);
});

test("agent token input rejects invalid labels and scopes", async () => {
  const { parseAgentTokenInput } = await import("../lib/me-tokens.ts");
  assert.deepEqual(parseAgentTokenInput({ label: " research ", scope: "read_only" }), {
    label: "research",
    scope: "read_only",
  });
  assert.equal(parseAgentTokenInput({ label: "", scope: "read_only" }), null);
  assert.equal(parseAgentTokenInput({ label: "a".repeat(41), scope: "read_only" }), null);
  assert.equal(parseAgentTokenInput({ label: "research", scope: "admin" }), null);
});
