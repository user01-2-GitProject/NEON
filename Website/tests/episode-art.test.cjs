const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Episode art: the path helpers, who may upload, the upload/delete route,
// the public picture route, and the RSS <itunes:image> on each item.

function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (name in modules) return modules[name];
    if (name.startsWith("node:")) return require(name);
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

const EP = "22222222-2222-4222-8222-222222222222";
const SHOW = "11111111-1111-4111-8111-111111111111";

test("episode art paths: only our own upload links count", async () => {
  const { episodeArtPath, isEpisodeArtPath, episodeArtwork } = await import("../lib/episode-art.ts");
  const path = episodeArtPath(EP, "2n9c");
  assert.equal(path, `/episode-art/${EP}?u=2n9c`);
  assert.equal(isEpisodeArtPath(EP, path), true);
  assert.equal(episodeArtwork({ id: EP, image_url: path }), path);
  // Someone else's episode, a pasted link, or nothing: use the show's cover.
  assert.equal(episodeArtwork({ id: SHOW, image_url: path }), null);
  assert.equal(episodeArtwork({ id: EP, image_url: "https://evil.example/x.png" }), null);
  assert.equal(episodeArtwork({ id: EP, image_url: `/episode-art/${EP}?u=a&x=1` }), null);
  assert.equal(episodeArtwork({ id: EP, image_url: null }), null);
});

test("members may upload and remove art on their own episodes (route checks ownership)", async () => {
  const { isCreatorPath, bearerRequestAllowed } = await import("../lib/api-tokens.ts");
  assert.equal(isCreatorPath(`/api/episodes/${EP}/artwork`, "POST", "multipart/form-data; boundary=x"), true);
  assert.equal(isCreatorPath(`/api/episodes/${EP}/artwork`, "DELETE"), true);
  assert.equal(isCreatorPath(`/api/episodes/${EP}/artwork`, "PUT"), false);
  assert.equal(isCreatorPath(`/api/episodes/not-a-uuid/artwork`, "POST"), false);
  assert.equal(
    bearerRequestAllowed({ scope: "read_write", role: "member", ownerApproved: false, method: "POST", pathname: `/api/episodes/${EP}/artwork` }),
    true,
  );
  assert.equal(
    bearerRequestAllowed({ scope: "read", role: "member", ownerApproved: false, method: "POST", pathname: `/api/episodes/${EP}/artwork` }),
    false,
  );
});

function png(w, h) {
  const b = Buffer.alloc(40);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(0x0d0a1a0a, 4);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "ascii");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

function uploadHarness({ caller = { userId: "u1", role: "member", ownerApproved: false }, owns = true, failStore = null } = {}) {
  const calls = { stored: [], deleted: [], updates: [], sanitize: [] };
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    if (/from episodes where id/.test(text)) return values[0] === EP ? [{ id: EP, show_id: SHOW }] : [];
    if (/update episodes set image_url/.test(text)) {
      calls.updates.push(values);
      return [];
    }
    throw new Error(`unexpected query: ${text}`);
  };
  const storageMod = {
    EPISODE_ART_NEEDS_BUCKET: "needs bucket",
    getStorage: () => ({
      putEpisodeArt: async (id, bytes, type) => {
        if (failStore) throw failStore;
        calls.stored.push({ id, size: bytes.length, type });
      },
      deleteEpisodeArt: async (id) => calls.deleted.push(id),
    }),
  };
  const modules = {
    "next/server": { NextResponse: { json: (data, init) => Response.json(data, init) } },
    "@/auth": { auth: async () => null },
    "@/lib/current-user": { currentCaller: async () => caller },
    "@/lib/moderation": { moderate: async () => ({ ok: true }) },
    "@/lib/cover-fit": require("../lib/cover-fit.ts"),
    "@/lib/db": { sql },
    "@/lib/episode-art": require("../lib/episode-art.ts"),
    "@/lib/errors": { sanitizeError: (err, ctx) => calls.sanitize.push(ctx) },
    "@/lib/show-access": { callerCanManageShow: async () => owns },
    "@/lib/storage": storageMod,
  };
  return { route: load("app/api/episodes/[id]/artwork/route.ts", modules), calls };
}

const ctx = (id = EP) => ({ params: Promise.resolve({ id }) });
const upload = (bytes) => {
  const form = new FormData();
  form.append("file", new File([bytes], "art.png", { type: "image/png" }));
  return new Request(`https://app.test/api/episodes/${EP}/artwork`, { method: "POST", body: form });
};

test("uploading good art stores it in R2 and points the episode at it", async () => {
  const { route, calls } = uploadHarness();
  const res = await route.POST(upload(png(1400, 1400)), ctx());
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.match(body.image_url, new RegExp(`^/episode-art/${EP}\\?u=[0-9a-z]+$`));
  assert.deepEqual(calls.stored, [{ id: body.image_url.split("?u=")[1], size: 40, type: "image/png" }]);
  assert.deepEqual(calls.updates, [[body.image_url, EP]]);
});

test("a picture that isn't square is fitted to Apple's rules, not refused", async () => {
  const { encode } = await import("fast-png");
  const { route, calls } = uploadHarness();
  const wide = Buffer.from(encode({ width: 1200, height: 800, data: new Uint8Array(1200 * 800 * 3).fill(90), channels: 3 }));
  const res = await route.POST(upload(wide), ctx());
  assert.equal(res.status, 200);
  assert.equal(calls.stored.length, 1);
  assert.equal(calls.stored[0].type, "image/jpeg");
});

test("files that aren't pictures are refused before anything is stored", async () => {
  const { route, calls } = uploadHarness();
  const res = await route.POST(upload(Buffer.from("hello, not a picture")), ctx());
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /JPG or PNG/);
  assert.equal(calls.stored.length, 0);
  assert.equal(calls.updates.length, 0);
});

test("someone else's episode looks missing, and signed-out callers are asked to sign in", async () => {
  const notMine = uploadHarness({ owns: false });
  assert.equal((await notMine.route.POST(upload(png(1400, 1400)), ctx())).status, 404);
  assert.equal((await notMine.route.DELETE(new Request("https://app.test", { method: "DELETE" }), ctx())).status, 404);
  assert.equal(notMine.calls.stored.length + notMine.calls.deleted.length + notMine.calls.updates.length, 0);
  const signedOut = uploadHarness({ caller: null });
  assert.equal((await signedOut.route.POST(upload(png(1400, 1400)), ctx())).status, 401);
  assert.equal((await uploadHarness().route.POST(upload(png(1400, 1400)), ctx("nope"))).status, 404);
});

test("a storage failure is reported and leaves the episode alone", async () => {
  const { route, calls } = uploadHarness({ failStore: new Error("R2 down") });
  const res = await route.POST(upload(png(1400, 1400)), ctx());
  assert.equal(res.status, 503);
  assert.deepEqual(calls.sanitize, ["episode artwork store"]);
  assert.equal(calls.updates.length, 0);
});

test("removing art detaches the picture without deleting shared bytes", async () => {
  const { route, calls } = uploadHarness();
  const res = await route.DELETE(new Request("https://app.test", { method: "DELETE" }), ctx());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { image_url: null });
  assert.deepEqual(calls.deleted, []);
  assert.deepEqual(calls.updates, [[EP]]);
});

function serveHarness(row, art, observe) {
  const sql = async () => (row ? [row] : []);
  const modules = {
    "@/lib/db": { sql },
    "@/lib/cover": require("../lib/cover.ts"),
    "@/lib/episode-art": require("../lib/episode-art.ts"),
    "@/lib/storage": { getStorage: () => ({ getEpisodeArt: async key => { observe?.(key); return art; } }) },
  };
  return load("app/episode-art/[id]/route.ts", modules).GET;
}

test("the picture route serves uploaded art, else sends you to the show's cover", async () => {
  const row = { id: EP, image_url: `/episode-art/${EP}?u=abc`, show_id: SHOW, show_title: "My Show", show_image_url: null };
  const get = serveHarness(row, { bytes: png(1400, 1400), contentType: "image/png" });
  const res = await get(new Request(`https://app.test/episode-art/${EP}`), ctx());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");

  const fallback = serveHarness({ ...row, image_url: null }, null);
  const redirect = await fallback(new Request(`https://app.test/episode-art/${EP}`), ctx());
  assert.equal(redirect.status, 302);
  assert.match(redirect.headers.get("location"), new RegExp(`^https://app\\.test/art/${SHOW}\\?v=`));

  assert.equal((await serveHarness(null, null)(new Request("https://app.test"), ctx())).status, 404);
});

test("the RSS item carries <itunes:image> only for episodes with their own art", async () => {
  const show = { id: SHOW, title: "My Show", description: "d" };
  const base = { title: "t", show_notes: "n", byte_size: 10, content_type: "audio/mpeg", duration_seconds: 60, published_at: "2026-12-01T00:00:00.000Z" };
  const withArt = { ...base, id: EP, audio_url: `/api/episodes/${EP}/audio`, image_url: `/episode-art/${EP}?u=abc` };
  const plain = { ...base, id: "33333333-3333-4333-8333-333333333333", audio_url: "/api/episodes/x/audio", image_url: null };
  const sql = async (strings) => {
    const q = strings.join("?");
    if (q.includes("from shows")) return [show];
    if (q.includes("from app_settings")) return [];
    return [withArt, plain];
  };
  const { GET } = load("app/feed/[token]/route.ts", {
    "@/lib/db": { sql },
    "@/lib/cover": require("../lib/cover.ts"),
    "@/lib/episode-art": require("../lib/episode-art.ts"),
    "@/lib/genres": require("../lib/genres.ts"),
    "@/lib/feed-cap": require("../lib/feed-cap.ts"),
    "@/lib/corrections": require("../lib/corrections.ts"),
  });
  const body = await (await GET(new Request("https://pods.example/feed/tok"), { params: Promise.resolve({ token: "tok" }) })).text();
  const items = body.split("<item>").slice(1);
  assert.match(items[0], new RegExp(`<itunes:image href="https://pods\\.example/episode-art/${EP}\\?u=abc" />`));
  assert.doesNotMatch(items[1], /itunes:image/);
});

test("members may edit their own show's setup and cover from the app", async () => {
  const { isCreatorPath } = await import("../lib/api-tokens.ts");
  assert.equal(isCreatorPath(`/api/shows/${SHOW}/spec`, "PUT"), true);
  assert.equal(isCreatorPath(`/api/shows/${SHOW}/spec`, "DELETE"), false);
  assert.equal(isCreatorPath(`/api/shows/${SHOW}/artwork`, "POST"), true);
  assert.equal(isCreatorPath(`/api/shows/${SHOW}/artwork`, "DELETE"), true);
  assert.equal(isCreatorPath(`/api/shows/${SHOW}`, "PATCH"), false); // owner-only settings stay owner-only
  assert.equal(isCreatorPath(`/api/shows/${SHOW}`, "DELETE"), false);
});

test("new episodes keep their cover when the show default changes", async () => {
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  const db = createSqliteClient(":memory:");
  const run = (text, ...params) => db.all({ text, params });
  const first = "a".repeat(32);
  const second = "b".repeat(32);
  await run("insert into shows(id,title,default_episode_art_url) values(?,?,?)", SHOW, "Show", `/art/${SHOW}?episode=${first}`);
  await run("insert into episodes(id,show_id,title) values(?,?,?)", EP, SHOW, "One");
  await run("update shows set default_episode_art_url = ? where id = ?", `/art/${SHOW}?episode=${second}`, SHOW);
  await run("insert into episodes(id,show_id,title) values(?,?,?)", "next", SHOW, "Two");
  const rows = await run("select image_url from episodes order by title");
  assert.deepEqual(rows.map(r => r.image_url), [`/episode-art/${EP}?u=${first}`, `/episode-art/next?u=${second}`]);
  let key;
  const get = serveHarness({ id: EP, image_url: rows[0].image_url, show_id: SHOW }, { bytes: png(1400, 1400), contentType: "image/png" }, k => { key = k; });
  await get(new Request("https://app.test" + rows[0].image_url), ctx());
  assert.equal(key, first);
});
