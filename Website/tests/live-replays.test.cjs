const { test } = require("node:test");
const assert = require("node:assert/strict");

const owner = { userId: "o1", email: "o@x.com", role: "owner", ownerApproved: true, tokenId: null, tokenLabel: null };
const member = { userId: "m1", email: "m@x.com", role: "member", ownerApproved: false, tokenId: null, tokenLabel: null };

// A stand-in for the R2 binding: keeps parts and joins them on complete.
function fakeBucket() {
  const objects = new Map();
  const uploads = new Map();
  let next = 0;
  return {
    objects,
    async createMultipartUpload(key, opts) {
      const uploadId = `up${++next}`;
      uploads.set(uploadId, { key, type: opts?.httpMetadata?.contentType, parts: new Map() });
      return { uploadId };
    },
    resumeMultipartUpload(key, uploadId) {
      const up = uploads.get(uploadId);
      return {
        async uploadPart(partNumber, value) {
          up.parts.set(partNumber, new Uint8Array(value));
          return { partNumber, etag: `e${partNumber}` };
        },
        async complete(parts) {
          const all = parts.map((p) => up.parts.get(p.partNumber));
          const size = all.reduce((n, b) => n + b.byteLength, 0);
          const bytes = new Uint8Array(size);
          let at = 0;
          for (const b of all) { bytes.set(b, at); at += b.byteLength; }
          objects.set(key, { bytes, type: up.type });
        },
      };
    },
    async put(key, value, opts) { objects.set(key, { bytes: new Uint8Array(value), type: opts?.httpMetadata?.contentType }); },
    async head(key) { const o = objects.get(key); return o ? { size: o.bytes.byteLength, httpMetadata: { contentType: o.type } } : null; },
    async get(key, opts) {
      const o = objects.get(key);
      if (!o) return null;
      const { offset = 0, length = o.bytes.byteLength } = opts?.range ?? {};
      return { body: new Blob([o.bytes.subarray(offset, offset + length)]).stream(), size: o.bytes.byteLength, httpMetadata: { contentType: o.type } };
    },
  };
}

test("live replays: upload in parts, draft until approved, hide again", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { useDriver, sql } = await import("../lib/db.ts");
  const r = await import("../lib/live-replays.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role, owner_approved) values ('o1', 'o@x.com', 'owner', 1), ('m1', 'm@x.com', 'member', 0)`;
  const bucket = fakeBucket();

  // Bad input is refused; members can't start an upload.
  assert.throws(() => r.checkNewReplay({ title: "x", content_type: "application/pdf", byte_size: 10 }), (e) => e.status === 400);
  assert.throws(() => r.checkNewReplay({ title: " ", content_type: "video/mp4", byte_size: 10 }), (e) => e.status === 400);
  assert.throws(() => r.checkNewReplay({ title: "x", content_type: "video/mp4", byte_size: r.REPLAY_MAX_BYTES + 1 }), (e) => e.status === 400);
  const size = r.REPLAY_PART_SIZE + 1000;
  const input = r.checkNewReplay({ title: " Diamond  Hands live ", topic: "The Fed", recorded_on: "2026-12-28", content_type: "video/mp4", byte_size: size });
  await assert.rejects(() => r.createReplay(sql, bucket, member, input), (e) => e.status === 403);

  const started = await r.createReplay(sql, bucket, owner, input);
  assert.equal(started.parts, 2);
  assert.equal(started.part_size, r.REPLAY_PART_SIZE);
  let replay = await r.getReplay(sql, started.id);
  assert.equal(replay.title, "Diamond Hands live");
  assert.equal(replay.status, "uploading");

  // Not listed for anyone yet; can't be approved mid-upload.
  assert.equal((await r.listReplays(sql)).length, 0);
  await assert.rejects(() => r.updateReplay(sql, owner, started.id, { status: "approved" }), (e) => e.status === 409);

  // Parts must be the right size; the last one carries the rest.
  await assert.rejects(() => r.uploadReplayPart(sql, bucket, owner, started.id, 1, new Uint8Array(5)), (e) => e.status === 400);
  await assert.rejects(() => r.uploadReplayPart(sql, bucket, owner, started.id, 3, new Uint8Array(1000)), (e) => e.status === 400);
  const p1 = await r.uploadReplayPart(sql, bucket, owner, started.id, 1, new Uint8Array(r.REPLAY_PART_SIZE).fill(1));
  const p2 = await r.uploadReplayPart(sql, bucket, owner, started.id, 2, new Uint8Array(1000).fill(2));
  await assert.rejects(() => r.completeReplay(sql, bucket, owner, started.id, { parts: [p1] }), (e) => e.status === 400);
  replay = await r.completeReplay(sql, bucket, owner, started.id, { parts: [p2, p1], duration_seconds: 2650.4 });
  assert.equal(replay.status, "draft");
  assert.equal(replay.duration_seconds, 2650);
  assert.equal(bucket.objects.get(r.videoKey(started.id)).bytes.byteLength, size);
  await assert.rejects(() => r.uploadReplayPart(sql, bucket, owner, started.id, 2, new Uint8Array(1000)), (e) => e.status === 409);

  // Drafts: owners see them, everyone else doesn't.
  assert.equal((await r.listReplays(sql)).length, 0);
  assert.equal((await r.listReplays(sql, { includeDrafts: true })).length, 1);
  assert.equal(r.canWatch(replay, null), false);
  assert.equal(r.canWatch(replay, member), false);
  assert.equal(r.canWatch(replay, owner), true);

  // Picture: owners only, images only.
  await assert.rejects(() => r.putReplayPoster(sql, bucket, owner, started.id, new Uint8Array(10), "text/html"), (e) => e.status === 400);
  await assert.rejects(() => r.putReplayPoster(sql, bucket, member, started.id, new Uint8Array(10), "image/jpeg"), (e) => e.status === 403);
  replay = await r.putReplayPoster(sql, bucket, owner, started.id, new Uint8Array(10), "image/jpeg");
  assert.equal(replay.has_poster, true);

  // Approve: on the LIVE tab for everyone. Hide: back to a draft, still kept.
  await assert.rejects(() => r.updateReplay(sql, member, started.id, { status: "approved" }), (e) => e.status === 403);
  replay = await r.updateReplay(sql, owner, started.id, { status: "approved" });
  assert.equal(replay.status, "approved");
  assert.ok(replay.approved_at);
  assert.equal(r.canWatch(replay, null), true);
  assert.equal((await r.listReplays(sql))[0].id, started.id);
  replay = await r.updateReplay(sql, owner, started.id, { status: "draft" });
  assert.equal(replay.status, "draft");
  assert.equal(replay.approved_at, null);
  assert.equal((await r.listReplays(sql)).length, 0);
  assert.ok(await r.getReplay(sql, started.id));
});

test("live replays: video ranges for seeking", async () => {
  const r = await import("../lib/live-replays.ts");
  assert.equal(r.parseRange(null, 100), null);
  assert.deepEqual(r.parseRange("bytes=0-9", 100), { start: 0, end: 9 });
  assert.deepEqual(r.parseRange("bytes=90-", 100), { start: 90, end: 99 });
  assert.deepEqual(r.parseRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(r.parseRange("bytes=50-500", 100), { start: 50, end: 99 });
  assert.equal(r.parseRange("bytes=100-", 100), "bad");
  assert.equal(r.parseRange("bytes=5-1", 100), "bad");
  assert.equal(r.parseRange("items=0-1", 100), "bad");

  const bucket = fakeBucket();
  await bucket.put("k", new Uint8Array([1, 2, 3, 4, 5]), { httpMetadata: { contentType: "video/mp4" } });
  const whole = await r.serveReplayObject(new Request("https://x/v"), bucket, "k", "public");
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("content-length"), "5");
  const part = await r.serveReplayObject(new Request("https://x/v", { headers: { range: "bytes=1-2" } }), bucket, "k", "public");
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 1-2/5");
  assert.deepEqual([...new Uint8Array(await part.arrayBuffer())], [2, 3]);
  const bad = await r.serveReplayObject(new Request("https://x/v", { headers: { range: "bytes=9-" } }), bucket, "k", "public");
  assert.equal(bad.status, 416);
  const missing = await r.serveReplayObject(new Request("https://x/v"), bucket, "nope", "public");
  assert.equal(missing.status, 404);
});

test("live replays: lengths and days read plainly", async () => {
  const ui = await import("../components/LiveReplays.tsx");
  assert.equal(ui.replayLength(null), null);
  assert.equal(ui.replayLength(2650), "44 min");
  assert.equal(ui.replayLength(3600), "1 hr");
  assert.equal(ui.replayLength(3900), "1 hr 5 min");
  assert.equal(ui.replayDay({ recorded_on: "2026-12-28", created_at: "2026-12-29T01:00:00Z" }), "Dec 28");
});
