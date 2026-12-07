const { test } = require("node:test");
const assert = require("node:assert/strict");

function fakeSql(responses = []) {
  const calls = [];
  const fn = async (strings, ...values) => {
    calls.push({ text: strings.join("?"), values });
    return responses[calls.length - 1] ?? [];
  };
  fn.calls = calls;
  fn.transaction = async (cb) => { const out = []; for (const q of cb((s, ...v) => ({ s, v }))) out.push(await fn(q.s, ...q.v)); return out; };
  return fn;
}

test("parseDisplayName trims, allows empty clear, rejects long values", async () => {
  const { parseDisplayName } = await import("../lib/profile.ts");
  assert.equal(parseDisplayName("  Jimmy  Neutron "), "Jimmy Neutron");
  assert.equal(parseDisplayName(""), null);
  assert.equal(parseDisplayName(null), null);
  assert.deepEqual(parseDisplayName("a".repeat(61)), { error: "Display name must be 60 characters or less." });
});

test("parseUsername normalizes, validates, and allows clearing", async () => {
  const { parseUsername } = await import("../lib/profile.ts");
  assert.equal(parseUsername("Jimmy_N"), "jimmy_n");
  assert.equal(parseUsername(""), null);
  assert.equal(parseUsername(null), null);
  assert.deepEqual(parseUsername("ab"), { error: "Username must be 3-30 characters." });
  assert.deepEqual(parseUsername("bad-name"), {
    error: "Username can use letters, numbers, and underscores, and must start/end with a letter or number.",
  });
});

test("saveUserProfile maps unique violations to 409", async () => {
  const { saveUserProfile } = await import("../lib/profile.ts");
  const db = async () => { const err = new Error("dup"); err.code = "23505"; throw err; };
  const out = await saveUserProfile(db, "u1", { display_name: "A", username: "taken" });
  assert.deepEqual(out, { error: "That username is already taken.", status: 409 });
});

test("getUserProfile falls back before migration 023", async () => {
  const { getUserProfile } = await import("../lib/profile.ts");
  let n = 0;
  const db = async () => {
    n += 1;
    if (n === 1) { const err = new Error("missing"); err.code = "42703"; throw err; }
    return [{ id: "u1", email: "a@b.com" }];
  };
  const out = await getUserProfile(db, "u1");
  assert.deepEqual(out, { id: "u1", email: "a@b.com", display_name: null, username: null, avatar_url: null });
});
