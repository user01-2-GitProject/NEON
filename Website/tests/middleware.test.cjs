const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { NextRequest } = require("next/server");
const { encode } = require("next-auth/jwt");

const secret = "0123456789abcdef0123456789abcdef";
process.env.AUTH_SECRET = secret;
process.env.AUTH_TRUST_HOST = "true";
process.env.OWNER_EMAILS = "owner@example.com";
const middleware = require("../middleware.ts").default;
const { useDriver, sql } = require("../lib/db.ts");
const { createSqliteClient } = require("../lib/db-sqlite.ts");
beforeEach(async () => {
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role, owner_approved) values
    ('test-user', 'owner@example.com', 'owner', true),
    ('member-user', 'member@example.com', 'member', false),
    ('staff-user', 'staff@example.com', 'member', false)`;
});

async function request(path, { email, role, method = "GET", authorization, secure = false } = {}) {
  const protocol = secure ? "https" : "http";
  const headers = { host: "localhost:3000", "x-forwarded-proto": protocol };
  if (email) {
    const cookie = secure ? "__Secure-authjs.session-token" : "authjs.session-token";
    const jwt = await encode({ token: { email, role, sub: email === "owner@example.com" ? "test-user" : email === "staff@example.com" ? "staff-user" : "member-user" }, secret, salt: cookie });
    headers.cookie = `${cookie}=${jwt}`;
  }
  if (authorization) headers.authorization = authorization;
  return middleware(new NextRequest(`${protocol}://localhost:3000${path}`, { method, headers }));
}

test("Auth.js v5 session advances through middleware", async () => {
  const member = await request("/", { email: "member@example.com", role: "member" });
  assert.equal(member.status, 200);
  assert.equal(member.headers.get("x-middleware-next"), "1");
  assert.equal((await request("/", { email: "member@example.com", role: "member", secure: true })).status, 200);

  const owner = await request("/api/shows", { email: "owner@example.com", role: "owner", method: "POST" });
  assert.equal(owner.status, 200);
  assert.equal(owner.headers.get("x-middleware-next"), "1");
  assert.equal((await request("/api/shows", { email: "member@example.com", role: "member", method: "POST" })).status, 403);
});

test("members may manage subscriptions but cannot mutate other APIs", async () => {
  const subscriptions = await request("/api/subscriptions", { email: "member@example.com", role: "member", method: "POST" });
  assert.equal(subscriptions.status, 200);
  assert.equal(subscriptions.headers.get("x-middleware-next"), "1");
  assert.equal((await request("/api/shows", { email: "member@example.com", role: "member", method: "POST" })).status, 403);
});

test("anonymous, public, and bearer routes keep their policy", async () => {
  assert.equal((await request("/api/shows")).status, 401);
  // Browsing is open to guests; signing in is optional.
  for (const path of ["/", "/browse", "/ask", "/subscriptions", "/shows/example"]) assert.equal((await request(path)).status, 200, path);
  assert.equal((await request("/api/subscriptions")).status, 401);
  const page = await request("/shows/new");
  assert.equal(page.status, 307);
  assert.equal(new URL(page.headers.get("location")).searchParams.get("next"), "/shows/new");
  assert.equal((await request("/shows/example/edit")).status, 307);
  assert.equal((await request("/profile")).status, 307);
  assert.equal((await request("/feed/example")).status, 200);
  assert.equal((await request("/beating-the-s-p/feed.xml")).headers.get("x-middleware-next"), "1");
  assert.equal((await request("/ai-a-ok-with-al-ellem-llm/feed.xml")).headers.get("x-middleware-next"), "1");
  assert.equal((await request("/beating-the-s-p/feed.xml", { method: "POST" })).status, 307);
  assert.equal((await request("/api/clips/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")).headers.get("x-middleware-next"), "1");
  assert.equal((await request("/api/clips/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", { method: "HEAD" })).headers.get("x-middleware-next"), "1");
  const clipGet = await request("/clips/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.mp4");
  const clipHead = await request("/clips/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.mp4", { method: "HEAD" });
  assert.equal(clipGet.headers.get("x-middleware-next"), "1");
  assert.equal(clipHead.headers.get("x-middleware-next"), "1");
  assert.equal(clipGet.headers.get("set-cookie"), null);
  assert.equal(clipHead.headers.get("set-cookie"), null);
  assert.equal((await request("/clips/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.mp4", { method: "POST" })).status, 307);
  assert.equal((await request("/clips/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")).status, 307);
  assert.equal((await request("/api/episodes/example/audio?feed=example")).status, 200);
  assert.equal((await request("/api/episodes/example/audio?feed=example", { method: "HEAD" })).status, 200);
  assert.equal((await request("/api/episodes/example/audio", { method: "HEAD" })).status, 401);
  assert.equal((await request("/api/shows", { email: "owner@example.com", role: "owner", authorization: "Bearer invalid" })).status, 401);
  assert.equal((await request("/api/tokens", { email: "owner@example.com", role: "owner", authorization: "Bearer invalid" })).status, 403);
});

test("Google can open a transcript to read its noindex; everything else under /api/episodes stays shut", async () => {
  const script = "/api/episodes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/script";
  for (const method of ["GET", "HEAD"]) assert.equal((await request(script, { method })).headers.get("x-middleware-next"), "1", method);
  assert.equal((await request(script, { method: "POST" })).status, 401);
  assert.equal((await request(script, { authorization: "Bearer invalid" })).status, 401);
  assert.equal((await request(script.replace("/script", "/audio"))).status, 401);
  const atlas = await request("/5W");
  assert.equal(atlas.status, 308);
  assert.equal(new URL(atlas.headers.get("location")).pathname, "/5w");
});

const LIVE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("live sessions: members participate, only owners create and moderate", async () => {
  const member = { email: "member@example.com", role: "member" };
  for (const action of ["join", "leave", "heartbeat", "turns", "speak"]) {
    const res = await request(`/api/live/${LIVE}/${action}`, { ...member, method: "POST" });
    assert.equal(res.headers.get("x-middleware-next"), "1", action);
  }
  assert.equal((await request("/api/live/sessions", { ...member, method: "POST" })).status, 403);
  assert.equal((await request(`/api/live/${LIVE}`, { ...member, method: "PATCH" })).status, 403);
  assert.equal((await request(`/api/live/${LIVE}/participants/${LIVE}`, { ...member, method: "PATCH" })).status, 403);
  assert.equal((await request(`/api/live/${LIVE}/turns/x`, { ...member, method: "POST" })).status, 403);
  assert.equal((await request("/api/live/sessions", { ...member })).headers.get("x-middleware-next"), "1");
  const owner = await request("/api/live/sessions", { email: "owner@example.com", role: "owner", method: "POST" });
  assert.equal(owner.headers.get("x-middleware-next"), "1");
  assert.equal((await request(`/api/live/${LIVE}/join`, { method: "POST" })).status, 401);
});

test("a bearer token cannot mint tokens, even on the member mint route", async () => {
  const res = await request("/api/me/tokens", { method: "POST", authorization: "Bearer npt_" + "e".repeat(64) });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, "Please sign in on the website to do this. An app key can't.");
  // a cookie session may mint
  const cookie = await request("/api/me/tokens", { email: "member@example.com", role: "member", method: "POST" });
  assert.equal(cookie.headers.get("x-middleware-next"), "1");
});

test("members reach the show-creator routes; uploads and other show writes stay owner-only", async () => {
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const member = { email: "member@example.com", role: "member", method: "POST" };
  for (const path of ["/api/shows/spec", `/api/shows/${id}/generate`, `/api/runs/${id}/cancel`]) {
    assert.equal((await request(path, member)).status, 200, path);
  }
  assert.equal((await request(`/api/episodes/${id}/audio`, member)).status, 403);
  assert.equal((await request(`/api/shows/${id}`, { ...member, method: "PATCH" })).status, 403);
  assert.equal((await request(`/api/shows/${id}/generate`, { email: "member@example.com", role: "member" })).status, 200);
  assert.equal((await request("/api/shows/spec", { method: "POST" })).status, 401);
});

test("viewer answers guests, but a bearer call still goes through the token check", async () => {
  // The profile circle asks /api/viewer on every page; guests get a 200 so
  // signed-out pages log no errors.
  const guest = await request("/api/viewer");
  assert.equal(guest.status, 200);
  assert.equal(guest.headers.get("x-middleware-next"), "1");
  // A bearer call must NOT take the guest shortcut: the token check below is
  // what stamps the token's last-used time (#360). An invalid token is
  // rejected there instead of sailing through as a guest.
  assert.equal((await request("/api/viewer", { authorization: "Bearer invalid" })).status, 401);
  // The shortcut is read-only, and live status stays public either way.
  assert.equal((await request("/api/viewer", { method: "POST" })).status, 401);
  assert.equal((await request("/api/live/status")).status, 200);
  assert.equal((await request("/api/live/status", { authorization: "Bearer invalid" })).status, 200);
});

test("members may change their own name, picture, preferences and email", async () => {
  for (const [path, method] of [["/api/me/profile", "PATCH"], ["/api/me/avatar", "POST"], ["/api/me/avatar", "DELETE"], ["/api/me/preferences", "PATCH"], ["/api/me/confirm", "POST"], ["/api/me/email", "PUT"], ["/api/me/sessions", "DELETE"]]) {
    assert.equal((await request(path, { email: "member@example.com", role: "member", method })).status, 200, path);
  }
});

test("a sign-in ended by logging out everywhere can't change anything", async () => {
  const { useDriver, sql } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, sessions_ended_at) values ('test-user', 'owner@example.com', '2027-01-01T00:00:00Z')`;
  assert.equal((await request("/api/shows", { email: "owner@example.com", role: "owner", method: "POST" })).status, 401);
});

test("the public Live read path cannot bypass owner and bearer write permissions", async () => {
  const { useDriver, sql } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  const { tokenHash } = require("../lib/api-tokens.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role, owner_approved) values ('test-user', 'owner@example.com', 'owner', true), ('live-member', 'member@example.com', 'member', false)`;
  const tokens = [
    ["npt_" + "a".repeat(64), "read_only", "test-user"],
    ["npt_" + "b".repeat(64), "read_write", "test-user"],
    ["npt_" + "c".repeat(64), "read_write", "live-member"],
  ];
  for (const [token, scope, user] of tokens) await sql`insert into api_tokens (token_hash, label, scope, created_by) values (${await tokenHash(token)}, 'test', ${scope}, ${user})`;
  const call = (token, method) => request("/api/live/channel", { authorization: "Bearer " + token, method });
  assert.equal((await request("/api/live/channel")).status, 200);
  assert.equal((await request("/api/live/channel", { method: "HEAD" })).status, 200);
  assert.equal((await request("/api/live/channel/heartbeat", { method: "POST" })).status, 200);
  assert.equal((await request("/api/live/channel", { method: "PATCH" })).status, 401);
  assert.equal((await call(tokens[0][0], "PATCH")).status, 403);
  assert.equal((await call(tokens[1][0], "PATCH")).headers.get("x-middleware-next"), "1");
  assert.equal((await call(tokens[2][0], "PATCH")).status, 403);
  assert.equal((await call(tokens[0][0], "GET")).headers.get("x-middleware-next"), "1");
  process.env.OWNER_EMAILS = "";
  try {
    assert.equal((await call(tokens[1][0], "PATCH")).status, 403, "removed owner has no privileged write access");
  } finally { process.env.OWNER_EMAILS = "owner@example.com"; }
});

test("stale privileged cookie claims do not authorize writes", async () => {
  const owner = { email: "owner@example.com", role: "owner", method: "PATCH" };
  const channel = "/api/live/channel";
  assert.equal((await request(channel, owner)).headers.get("x-middleware-next"), "1");
  await sql`update users set owner_approved = false where id = 'test-user'`;
  assert.equal((await request(channel, owner)).status, 403);
  await sql`update users set owner_approved = true where id = 'test-user'`;
  process.env.STAFF_EMAILS = "staff@example.com";
  const staff = { email: "staff@example.com", role: "staff", method: "PATCH" };
  const episode = "/api/episodes/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  assert.equal((await request(episode, staff)).headers.get("x-middleware-next"), "1");
  delete process.env.STAFF_EMAILS;
  assert.equal((await request(episode, staff)).status, 403);
  await sql`delete from users where id = 'test-user'`;
  assert.equal((await request(channel, owner)).status, 401);
});
