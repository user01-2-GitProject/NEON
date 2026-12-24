const { test } = require("node:test");
const assert = require("node:assert/strict");

const member1 = { userId: "u1", email: "a@x.com", role: "member", ownerApproved: false, tokenId: null, tokenLabel: null };
const member2 = { userId: "u2", email: "b@x.com", role: "member", ownerApproved: false, tokenId: null, tokenLabel: null };
const owner = { userId: "u3", email: "o@x.com", role: "owner", ownerApproved: true, tokenId: null, tokenLabel: null };

test("forum: threads, replies, permissions and moderation", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { useDriver, sql } = await import("../lib/db.ts");
  const forum = await import("../lib/forum.ts");
  useDriver(createSqliteClient(":memory:"));
  try {
    await sql`insert into users (id, email) values ('u1', 'a@x.com'), ('u2', 'b@x.com'), ('u3', 'o@x.com')`;

    // Start a thread; empty titles are refused.
    await assert.rejects(() => forum.createThread(sql, member1, { title: "  ", body: "hi" }), (e) => e.status === 400);
    const { id } = await forum.createThread(sql, member1, { title: "  Hello   board ", category: "shows", body: "First post" });
    let thread = await forum.getThread(sql, id);
    assert.equal(thread.title, "Hello board");
    assert.equal(thread.category, "shows");
    assert.equal(thread.author, "Member");
    assert.equal(thread.pinned, false);

    // Category filter and search of the list.
    assert.equal((await forum.listThreads(sql, "shows")).length, 1);
    assert.equal((await forum.listThreads(sql, "help")).length, 0);

    // Only the author edits; only owners pin or hide; others cannot delete.
    await assert.rejects(() => forum.updateThread(sql, member2, id, { title: "Hijack" }), (e) => e.status === 403);
    await assert.rejects(() => forum.updateThread(sql, member1, id, { pinned: true }), (e) => e.status === 403);
    await assert.rejects(() => forum.deleteThread(sql, member2, id), (e) => e.status === 403);
    await forum.updateThread(sql, member1, id, { title: "Hello, again", body: "Edited post" });
    await forum.updateThread(sql, owner, id, { pinned: true });
    thread = await forum.getThread(sql, id);
    assert.equal(thread.title, "Hello, again");
    assert.equal(thread.pinned, true);

    // Replies: author edits, owner hides, count follows visible replies.
    const reply = await forum.createReply(sql, member2, id, { body: "Nice to be here" });
    assert.equal((await forum.getThread(sql, id)).reply_count, 1);
    await assert.rejects(() => forum.updateReply(sql, member1, reply.id, { body: "Nope" }), (e) => e.status === 403);
    await forum.updateReply(sql, member2, reply.id, { body: "Great to be here" });
    assert.equal((await forum.listReplies(sql, id))[0].body, "Great to be here");
    await forum.updateReply(sql, owner, reply.id, { hidden: true });
    assert.equal((await forum.listReplies(sql, id)).length, 0);
    assert.equal((await forum.listReplies(sql, id, true)).length, 1);
    assert.equal((await forum.getThread(sql, id)).reply_count, 0);

    // Hiding a thread removes it from the board unless an owner looks.
    await forum.updateThread(sql, owner, id, { hidden: true });
    assert.equal(await forum.getThread(sql, id), null);
    assert.equal((await forum.getThread(sql, id, true)).id, id);

    // Deleting the thread removes its replies.
    await forum.deleteThread(sql, member1, id);
    assert.equal(await forum.getThread(sql, id, true), null);
    assert.equal((await forum.listReplies(sql, id, true)).length, 0);
  } finally {
    useDriver(null);
  }
});

test("forum improvements: limits, search, hidden view, reports, edits and activity", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { useDriver, sql } = await import("../lib/db.ts");
  const forum = await import("../lib/forum.ts");
  const staff = { userId: "u4", email: "s@x.com", role: "staff", ownerApproved: false, tokenId: null, tokenLabel: null };
  useDriver(createSqliteClient(":memory:"));
  try {
    await sql`insert into users (id, email) values ('u1', 'a@x.com'), ('u2', 'b@x.com'), ('u3', 'o@x.com'), ('u4', 's@x.com')`;

    // Blocked language is refused; edits set edited_at.
    await assert.rejects(() => forum.createThread(sql, member1, { title: "Hello", body: "fuck this" }), (e) => e.status === 400);
    const { id } = await forum.createThread(sql, member1, { title: "Searchable title", category: "ideas", body: "first" });
    let thread = await forum.getThread(sql, id);
    assert.equal(thread.edited_at, null);
    assert.equal(thread.reported, false);
    await forum.updateThread(sql, member1, id, { body: "edited body" });
    thread = await forum.getThread(sql, id);
    assert.ok(thread.edited_at);

    // A reply by someone else marks activity and a "new replies" flag until the reader sees it.
    await new Promise((r) => setTimeout(r, 5));
    const reply = await forum.createReply(sql, member2, id, { body: "see https://example.com and **bold**" });
    thread = await forum.getThread(sql, id);
    assert.ok(thread.last_activity_at);
    let mine = await forum.listThreads(sql, undefined, { mineUserId: "u1" });
    assert.equal(mine.length, 1);
    assert.equal(mine[0].new_replies, true);
    await forum.markThreadSeen(sql, "u1", id);
    mine = await forum.listThreads(sql, undefined, { mineUserId: "u1" });
    assert.equal(mine[0].new_replies, false);
    assert.equal((await forum.listThreads(sql, undefined, { mineUserId: "u2" }))[0].id, id);

    // Search and paging options.
    assert.equal((await forum.listThreads(sql, undefined, { search: "edited body" })).length, 1);
    assert.equal((await forum.listThreads(sql, undefined, { search: "nothing here" })).length, 0);
    assert.equal((await forum.listThreads(sql, undefined, { limit: 1, offset: 1 })).length, 0);

    // Reports: not on your own post, idempotent, visible to owners.
    await assert.rejects(() => forum.reportPost(sql, member1, { target_type: "thread", target_id: id }), (e) => e.status === 400);
    await forum.reportPost(sql, member2, { target_type: "thread", target_id: id, reason: "spam" });
    await forum.reportPost(sql, member2, { target_type: "thread", target_id: id });
    assert.equal((await forum.getThread(sql, id)).reported, true);
    await forum.reportPost(sql, member1, { target_type: "reply", target_id: reply.id });
    assert.equal((await forum.listReplies(sql, id))[0].reported, true);

    // Cooldown: member2 just replied, so another post right away is refused.
    await assert.rejects(() => forum.createReply(sql, member2, id, { body: "again" }), (e) => e.status === 429);

    // Staff can pin and hide; moderation is logged; owners can list hidden threads.
    await forum.updateThread(sql, staff, id, { pinned: true });
    await forum.updateThread(sql, staff, id, { hidden: true });
    assert.equal((await forum.listThreads(sql)).length, 0);
    assert.equal((await forum.listThreads(sql, undefined, { includeHidden: true })).length, 1);
    const logs = await sql`select action from moderation_actions where target_id = ${id} order by id`;
    assert.deepEqual(logs.map((r) => r.action), ["forum_pin", "forum_hide"]);

    // Unhide restores the board; deleting the thread clears reports and visits.
    await forum.updateThread(sql, owner, id, { hidden: false });
    assert.equal((await forum.listThreads(sql)).length, 1);
    await forum.deleteThread(sql, owner, id);
    assert.equal((await sql`select count(*) as n from forum_reports`)[0].n, 0);
    assert.equal((await sql`select count(*) as n from forum_thread_visits`)[0].n, 0);
  } finally {
    useDriver(null);
  }
});
