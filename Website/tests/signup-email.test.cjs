const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

// The real Google sign-in callback from auth.ts, with Google and the browser stubbed.
let config;
let jar;
mock.module("next-auth", { defaultExport: (c) => { config = c; return { handlers: {}, auth: async () => null }; } });
mock.module("next/headers", { namedExports: { cookies: async () => jar } });
const { useDriver, sql } = require("../lib/db.ts");
const { createSqliteClient } = require("../lib/db-sqlite.ts");
require("../auth.ts");

const signIn = (email) => config.callbacks.jwt({ token: {}, account: { provider: "google" }, profile: { email, email_verified: true } });
const withCookie = (value) => {
  const deleted = [];
  jar = { get: () => (value === undefined ? undefined : { value }), delete: (c) => deleted.push(c) };
  return deleted;
};

test("ticking the box at sign-up puts them on the list, once", async () => {
  useDriver(createSqliteClient(":memory:"));
  const deleted = withCookie("1");
  const token = await signIn("new@example.com");
  assert.equal(token.email, "new@example.com");
  const [row] = await sql`select status, source from email_list where email = 'new@example.com'`;
  assert.deepEqual({ ...row }, { status: "on", source: "sign-up" });
  assert.deepEqual(deleted, [{ name: "neon_email_ask", path: "/api/auth" }]);
});

test("a normal sign-in adds nobody, and a broken list never blocks a sign-in", async () => {
  useDriver(createSqliteClient(":memory:"));
  withCookie(undefined);
  await signIn("back@example.com");
  assert.equal((await sql`select * from email_list`).length, 0);
  withCookie("1");
  await sql`drop table email_list`;
  assert.equal((await signIn("back@example.com")).email, "back@example.com");
});
