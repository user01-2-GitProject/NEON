const test = require("node:test");
const assert = require("node:assert/strict");

function scriptedSql(responses = []) {
  const calls = [];
  const fn = async (strings, ...values) => {
    calls.push({ text: strings.join("?"), values });
    return responses[calls.length - 1] ?? [];
  };
  fn.calls = calls;
  fn.transaction = async (cb) => { const out = []; for (const q of cb((s, ...v) => ({ s, v }))) out.push(await fn(q.s, ...q.v)); return out; };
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
  assert.match(db.calls[0].text, /not c\.hidden/);
  assert.equal(out[0].writer, undefined); // the public never sees writer details
  assert.doesNotMatch(db.calls[0].text, /join users|live_chat_mutes/); // public read stays lean
  assert.match(db.calls[0].text, /' \|\| \? \|\| ' days'/);
});

test("pruneChat deletes messages older than 3 days", async () => {
  const { pruneChat } = await import("../lib/live-chat.ts");
  const db = scriptedSql();
  await pruneChat(db);
  assert.match(db.calls[0].text, /delete from live_chat_messages where created_at </);
  assert.deepEqual(db.calls[0].values, [3]);
});

test("listChat gives owners each writer's standing", async () => {
  const { listChat } = await import("../lib/live-chat.ts");
  const db = scriptedSql([[{ id: "1", display_name: "A", body: "x", created_at: "2026-12-03T00:00:00Z", aired_turn_id: null,
    is_subscriber: true, is_owner: false, muted: true }]]);
  const [m] = await listChat(db, SESSION, { owner: true });
  assert.match(db.calls[0].text, /join users/);
  assert.deepEqual(m.writer, { subscriber: true, muted: true, owner: false });
});

test("moderateChat: owners only, valid actions, owners can't be muted", async () => {
  const { moderateChat } = await import("../lib/live-chat.ts");
  const writer = [{ user_id: "u9", is_owner: false }];
  const status = (caller, input, rows = writer) => moderateChat(scriptedSql([rows]), caller, input).then(() => 200, (e) => e.status);
  assert.equal(await status(member, { message_id: 1, action: "hide" }), 403);
  assert.equal(await status(owner, { message_id: "x", action: "hide" }), 400);
  assert.equal(await status(owner, { message_id: 1, action: "ban_forever" }), 400);
  assert.equal(await status(owner, { message_id: 1, action: "hide" }, []), 404);
  assert.equal(await status(owner, { message_id: 1, action: "mute" }, [{ user_id: "u1", is_owner: true }]), 400);
  assert.equal(await status(owner, { message_id: 1, action: "hide" }), 200);
});

test("moderateChat runs the right change for each action", async () => {
  const { moderateChat } = await import("../lib/live-chat.ts");
  const run = async (action) => {
    const db = scriptedSql([[{ user_id: "u9", is_owner: false }]]);
    await moderateChat(db, owner, { message_id: 7, action });
    return db.calls[1];
  };
  assert.match((await run("hide")).text, /update live_chat_messages set hidden = true where id = \?/);
  assert.match((await run("mute_hour")).text, /'now','\+1 hour'/);
  assert.match((await run("mute")).text, /muted_until = null/);
  assert.match((await run("unmute")).text, /delete from live_chat_mutes where user_id = \?/);
  const on = await run("subscriber_on");
  assert.deepEqual(on.values, [true, "u9"]);
  assert.deepEqual((await run("subscriber_off")).values, [false, "u9"]);
});
