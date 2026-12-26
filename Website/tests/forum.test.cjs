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
