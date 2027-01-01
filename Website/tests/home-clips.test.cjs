// The row of tall clips on the home page (jimmy, Jan 1): only owners put one up,
// only a clip of something that is out is shown, and it can be taken down.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const owner = { userId: "o1", email: "o@x.com", role: "owner", ownerApproved: true };
const member = { ...owner, userId: "m1", role: "member", ownerApproved: false };
const mp4 = () => Uint8Array.from([0, 0, 0, 24, ...Buffer.from("ftypisom"), 0, 0, 0, 0]);
const SHOW = "11111111-1111-4111-8111-111111111111";
const OUT = "22222222-2222-4222-8222-222222222222";
const DRAFT = "33333333-3333-4333-8333-333333333333";

test("clips: who may put one up, which are shown, and taking one down", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { useDriver, sql } = await import("../lib/db.ts");
  const c = await import("../lib/clips.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role, owner_approved) values ('o1', 'o@x.com', 'owner', 1), ('m1', 'm@x.com', 'member', 0)`;
  await sql`insert into shows (id, title, user_id) values (${SHOW}, 'A show', 'm1')`;
  await sql`insert into episodes (id, show_id, title, status) values (${OUT}, ${SHOW}, 'Out', 'published'), (${DRAFT}, ${SHOW}, 'Draft', 'draft')`;
  const saved = new Map();
  const bucket = { put: async (key, bytes, opts) => void saved.set(key, { bytes, type: opts.httpMetadata.contentType }) };
  const status = (n) => (e) => e.status === n;

  await assert.rejects(c.addClip(sql, bucket, member, { episodeId: OUT }, mp4()), status(403), "not even the show's own maker");
  await assert.rejects(c.addClip(sql, bucket, { ...owner, ownerApproved: false }, { episodeId: OUT }, mp4()), status(403));
  await assert.rejects(c.addClip(sql, bucket, owner, { episodeId: DRAFT }, mp4()), status(404));
  await assert.rejects(c.addClip(sql, bucket, owner, { episodeId: "nonsense" }, mp4()), status(404));
  await assert.rejects(c.addClip(sql, bucket, owner, { episodeId: OUT }, Buffer.from("<html><script>alert(1)</script>")), status(400));
  await assert.rejects(c.addClip(sql, bucket, owner, { episodeId: OUT }, new Uint8Array(c.CLIP_MAX_BYTES + 1)), status(413));
  assert.equal(saved.size, 0);

  const { id } = await c.addClip(sql, bucket, owner, { episodeId: OUT }, mp4());
  assert.equal(saved.get(c.clipKey(id)).type, "video/mp4");
  assert.deepEqual((await c.listClips(sql)).map((x) => ({ ...x })), [{ id, has_still: false, episode_id: OUT, title: "Out", show_title: "A show" }]);
  assert.equal(await c.clipIsUp(sql, id), true);

  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0]);
  await assert.rejects(c.addStill(sql, bucket, member, id, jpeg), status(403));
  await assert.rejects(c.addStill(sql, bucket, owner, id, Buffer.from("<svg onload=alert(1)>")), status(400));
  await c.addStill(sql, bucket, owner, id, jpeg);
  assert.equal(saved.get(c.stillKey(id)).type, "image/jpeg");
  assert.equal((await c.listClips(sql))[0].has_still, true);

  // An episode that goes back to a draft takes its clip along.
  await sql`update episodes set status = 'draft' where id = ${OUT}`;
  assert.deepEqual([(await c.listClips(sql)).length, await c.clipIsUp(sql, id)], [0, false]);
  await sql`update episodes set status = 'published' where id = ${OUT}`;

  await assert.rejects(c.hideClip(sql, member, id), status(403));
  await c.hideClip(sql, owner, id);
  assert.deepEqual([(await c.listClips(sql)).length, await c.clipIsUp(sql, id)], [0, false]);
  assert.equal(saved.size, 2, "the video and its still are kept");
  await assert.rejects(c.hideClip(sql, owner, crypto.randomUUID()), status(404));

  // A video made somewhere else: no episode, its own title.
  await assert.rejects(c.addClip(sql, bucket, member, { title: "Hogs" }, mp4()), status(403));
  await assert.rejects(c.addClip(sql, bucket, owner, { title: "  " }, mp4()), status(400));
  const own = await c.addClip(sql, bucket, owner, { title: " Hogs " }, mp4());
  assert.deepEqual((await c.listClips(sql)).map((x) => ({ ...x })), [{ id: own.id, has_still: false, episode_id: null, title: "Hogs", show_title: null }]);
  assert.equal(await c.clipIsUp(sql, own.id), true);
  await c.hideClip(sql, owner, own.id);
  assert.equal(await c.clipIsUp(sql, own.id), false);
});

test("the row sits under the latest episodes, and guests can play it", () => {
  const page = readFileSync("app/page.tsx", "utf8");
  const at = (text) => { assert.ok(page.includes(text), text); return page.indexOf(text); };
  assert.ok(at("<h2>Latest episodes</h2>") < at("<h2>Clips</h2>") && at("<h2>Clips</h2>") < at("home-featured-band"));
  assert.match(readFileSync("app/studio-home.css", "utf8"), /\.clip-row video \{[^}]*aspect-ratio: 9 \/ 16/);
  assert.match(readFileSync("middleware.ts", "utf8"), /req\.method === "GET" \|\| req\.method === "HEAD"\) && \/\^\\\/api\\\/clips/);
});
