const { test, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const { useDriver, sql, getSql } = require("../lib/db.ts");
const { createSqliteClient } = require("../lib/db-sqlite.ts");
const list = require("../lib/email-list.ts");

const EMAIL = "listener@example.com";
let session = null;
mock.module("@/auth", { namedExports: { auth: async () => session } });
mock.module("next/headers", { namedExports: { cookies: async () => ({ get: () => undefined }) } });
const route = () => require("../app/api/email-list/route.ts");

beforeEach(() => {
  useDriver(createSqliteClient(":memory:"));
  session = null;
  process.env.OWNER_EMAILS = "owner@example.com";
});

const row = async (email = EMAIL) => (await sql`select * from email_list where email = ${email}`)[0];
const post = (query, init = {}) => route().POST(new Request(`https://neon.test/api/email-list${query}`, { method: "POST", ...init }));
const json = (body) => ({ headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("saying yes keeps the words, the place and the time; leaving keeps the address off", async () => {
  assert.equal(await list.getEmailChoice(sql, EMAIL), null);
  await list.joinEmailList(sql, "Listener@Example.com", "settings");
  const yes = await row();
  assert.equal(yes.status, "on");
  assert.equal(yes.consent_text, list.CONSENT_TEXT);
  assert.equal(yes.source, "settings");
  assert.ok(yes.opted_in_at);
  assert.match(yes.token, /^[0-9a-f]{32}$/);
  await list.leaveEmailList(sql, EMAIL, "settings");
  assert.equal(await list.getEmailChoice(sql, EMAIL), "off");
  assert.ok((await row()).opted_out_at);
});

test("the link in an email takes someone off with no sign-in, the way Gmail and the page call it", async () => {
  await list.joinEmailList(sql, EMAIL, "home");
  const { token } = await row();
  // Gmail's own unsubscribe button: a form POST, no cookies.
  const gmail = await post(`?t=${token}`, { headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
  assert.equal(gmail.status, 200);
  assert.equal((await row()).status, "off");
  // "That was a mistake", then the page's own call.
  assert.equal((await post(`?t=${token}`, json({ on: true }))).status, 200);
  assert.equal((await row()).status, "on");
  assert.equal((await post(`?t=${token}`, json({ on: false }))).status, 200);
  assert.equal((await row()).status, "off");
});

test("a made-up link changes nothing", async () => {
  await list.joinEmailList(sql, EMAIL, "home");
  for (const t of ["", "nope", "0".repeat(32), "%27%20or%201=1"]) assert.equal((await post(`?t=${t}`)).status, 404, t);
  assert.equal((await row()).status, "on");
});

test("a typed address can be taken off but never added, and the answer doesn't say who is on the list", async () => {
  await list.joinEmailList(sql, EMAIL, "home");
  const known = await post("", json({ email: " Listener@Example.com " }));
  const stranger = await post("", json({ email: "stranger@example.com", on: true }));
  assert.deepEqual([known.status, await known.json()], [stranger.status, await stranger.json()]);
  assert.equal((await row()).status, "off");
  assert.equal(await row("stranger@example.com"), undefined);
  assert.equal((await post("", json({ email: "not an email" }))).status, 400);
});

test("only someone signed in can say yes, and only for their own address", async () => {
  assert.equal((await post("", json({ on: true }))).status, 401);
  await sql`insert into users (email) values (${EMAIL})`;
  session = { user: { email: EMAIL } };
  assert.equal((await post("", json({ on: true, source: "settings" }))).status, 200);
  assert.equal((await row()).status, "on");
  assert.equal((await post("", json({ on: "yes" }))).status, 400);
});

test("the sign-up box: ticked joins, empty is a no, and an empty box never removes an earlier yes", async () => {
  await list.applySignupChoice(sql, EMAIL, undefined);
  assert.equal(await list.getEmailChoice(sql, EMAIL), null);
  await list.applySignupChoice(sql, EMAIL, "0");
  assert.equal(await list.getEmailChoice(sql, EMAIL), "off");
  await list.applySignupChoice(sql, EMAIL, "1");
  assert.equal(await list.getEmailChoice(sql, EMAIL), "on");
  await list.applySignupChoice(sql, EMAIL, "0");
  assert.equal(await list.getEmailChoice(sql, EMAIL), "on");
  assert.match(list.signupCookie(true), /=1; path=\/api\/auth; samesite=lax; max-age=900/);
  assert.match(list.signupCookie(null), /max-age=0/);
});

test("the sign-up box starts checked", () => {
  assert.match(readFileSync("components/LoginForm.tsx", "utf8"), /\[emailMe, setEmailMe\] = useState\(true\)/);
});

test("only the owner downloads the list, and it holds only people who are on it", async () => {
  await list.joinEmailList(sql, EMAIL, "home");
  await list.joinEmailList(sql, "=cmd@example.com", "home");
  await list.joinEmailList(sql, "left@example.com", "home");
  await list.leaveEmailList(sql, "left@example.com", "settings");
  await sql`insert into users (email, role, owner_approved) values ('owner@example.com', 'owner', 1), (${EMAIL}, 'member', 1)`;
  const get = () => route().GET(new Request("https://neon.test/api/email-list"));
  assert.equal((await get()).status, 401);
  session = { user: { email: EMAIL } };
  assert.equal((await get()).status, 403);
  session = { user: { email: "owner@example.com" } };
  const res = await get();
  assert.equal(res.status, 200);
  const csv = await res.text();
  const { token } = await row();
  assert.ok(csv.includes(EMAIL) && csv.includes(`/email-choices?t=${token}`) && csv.includes(`/api/email-list?t=${token}`));
  assert.ok(!csv.includes("left@example.com"));
  assert.ok(csv.includes(`"'=cmd@example.com"`));
  assert.equal(await list.countEmailList(sql), 2);
});

test("deleting an account takes the address off the list entirely", async () => {
  const { deleteAccount } = require("../lib/account.ts");
  const [{ id }] = await sql`insert into users (email) values (${EMAIL}) returning id`;
  await list.joinEmailList(sql, EMAIL, "home");
  await deleteAccount(getSql(), id, EMAIL);
  assert.equal(await row(), undefined);
});

test("a read-only app key cannot change a member's email-list choice", async () => {
  const { tokenHash } = require("../lib/api-tokens.ts");
  const [{ id }] = await sql`insert into users (email) values (${EMAIL}) returning id`;
  const read = "npt_" + "a".repeat(64);
  const write = "npt_" + "b".repeat(64);
  await sql`insert into api_tokens (token_hash, label, scope, created_by) values
    (${await tokenHash(read)}, 'reader', 'read_only', ${id}),
    (${await tokenHash(write)}, 'writer', 'read_write', ${id})`;
  const choice = (token, on) => post("", { headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: JSON.stringify({ on, source: "settings" }) });
  assert.equal((await choice(read, true)).status, 401);
  assert.equal(await row(), undefined);
  assert.equal((await choice(write, true)).status, 200);
  assert.equal((await row()).status, "on");
  assert.equal((await choice(read, false)).status, 401);
  assert.equal((await row()).status, "on");
});
