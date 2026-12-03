const test = require("node:test");
const assert = require("node:assert/strict");

function scriptedSql(responses = []) {
  const calls = [];
  const fn = async (strings, ...values) => {
    calls.push({ text: strings.join("?"), values });
    return responses[calls.length - 1] ?? [];
  };
  fn.calls = calls;
  return fn;
}

const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER = "11111111-1111-4111-8111-111111111111";
const member = { userId: USER, email: "m@x", role: "member", ownerApproved: false, tokenId: null, tokenLabel: null };
const owner = { ...member, role: "owner", ownerApproved: true };

test("chatAccess: signed out reads, free users are asked to subscribe, subscribers and owners post", async () => {
  const { chatAccess } = await import("../lib/live-chat.ts");
  assert.equal(chatAccess(null, false), "read");
  assert.equal(chatAccess(member, false), "subscribe");
  assert.equal(chatAccess(member, true), "post");
  assert.equal(chatAccess(owner, false), "post");
  assert.equal(chatAccess({ role: "owner", ownerApproved: false }, false), "subscribe");
});

test("checkChat trims, caps length and refuses links", async () => {
  const { checkChat } = await import("../lib/live-chat.ts");
  assert.deepEqual(checkChat({ name: "  Jo ", body: " great   point " }), { name: "Jo", body: "great point" });
  for (const bad of [{ name: "Jo", body: "" }, { name: "", body: "hi" }, { name: "Jo", body: "x".repeat(281) },
    { name: "Jo", body: "see https://spam.example" }, { name: "Jo", body: "go to spam.com now" }, { name: "Jo", body: "www.x" }]) {
    assert.throws(() => checkChat(bad), (e) => e.status === 400, JSON.stringify(bad));
  }
});

test("postChat: subscriber posts with their own user id", async () => {
  const { postChat } = await import("../lib/live-chat.ts");
  const db = scriptedSql([[{ is_subscriber: true, muted: false, cooling_down: false }], [{ id: "9", created_at: "2026-12-03T00:00:00Z" }]]);
  const msg = await postChat(db, member, SESSION, { name: "Jo", body: "hi", user_id: "someone-else" });
  assert.equal(msg.id, 9);
  const insert = db.calls[1];
  assert.match(insert.text, /insert into live_chat_messages/);
  assert.deepEqual(insert.values, [SESSION, USER, "Jo", "hi", USER, 3]);
  assert.match(insert.text, /where not exists/);
});

test("postChat refuses free users, muted users and fast repeats", async () => {
  const { postChat } = await import("../lib/live-chat.ts");
  const status = (row, caller = member) => postChat(scriptedSql([[row]]), caller, SESSION, { name: "Jo", body: "hi" }).catch((e) => e.status);
  const base = { is_subscriber: true, muted: false, cooling_down: false };
  assert.equal(await status({ ...base, is_subscriber: false }), 403);
  // An owner posts even without the subscriber flag.
  const ownerDb = scriptedSql([[{ ...base, is_subscriber: false }], [{ id: "5", created_at: "2026-12-03T00:00:00Z" }]]);
  assert.equal((await postChat(ownerDb, owner, SESSION, { name: "Jo", body: "hi" })).id, 5);
  assert.equal(await status({ ...base, muted: true }), 403);
  assert.equal(await status({ ...base, cooling_down: true }), 429);
  // Two posts at once: the check passed but the guarded insert wrote nothing.
  assert.equal(await postChat(scriptedSql([[base], []]), member, SESSION, { name: "Jo", body: "hi" }).catch((e) => e.status), 429);
});

test("listChat hides hidden and old messages and returns oldest first", async () => {
  const { listChat } = await import("../lib/live-chat.ts");
  const db = scriptedSql([[
    { id: "2", display_name: "B", body: "two", created_at: "2026-12-03T00:00:02Z", aired_turn_id: "t1" },
    { id: "1", display_name: "A", body: "one", created_at: "2026-12-03T00:00:01Z", aired_turn_id: null },
  ]]);
  const out = await listChat(db, SESSION);
  assert.deepEqual(out.map((m) => [m.id, m.on_air]), [[1, false], [2, true]]);
  assert.match(db.calls[0].text, /not hidden/);
  assert.match(db.calls[0].text, /make_interval\(days =>/);
});

test("pruneChat deletes messages older than 3 days", async () => {
  const { pruneChat } = await import("../lib/live-chat.ts");
  const db = scriptedSql();
  await pruneChat(db);
  assert.match(db.calls[0].text, /delete from live_chat_messages where created_at </);
  assert.deepEqual(db.calls[0].values, [3]);
});
