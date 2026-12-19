const { test } = require("node:test");
const assert = require("node:assert/strict");

function fakeSql(rows = []) {
  const calls = [];
  const fn = async (strings, ...values) => {
    calls.push({ text: strings.join("?"), values });
    return rows;
  };
  fn.calls = calls;
  fn.transaction = async (cb) => { const out = []; for (const q of cb((s, ...v) => ({ s, v }))) out.push(await fn(q.s, ...q.v)); return out; };
  return fn;
}

test("publicAudioPath attaches the feed token to internal stream paths only", async () => {
  const { publicAudioPath } = await import("../lib/catalog.ts");
  assert.equal(publicAudioPath(null, "tok"), null);
  assert.equal(publicAudioPath("/api/episodes/abc/audio", "tok"), "/api/episodes/abc/audio?feed=tok");
  assert.equal(publicAudioPath("https://cdn.example.com/a.mp3", "tok"), "https://cdn.example.com/a.mp3");
});

test("browse is scoped to the caller, counts only published episodes and lists every active show", async () => {
  const { listBrowse } = await import("../lib/catalog.ts");
  const db = fakeSql([
    { id: "s1", title: "T", description: null, rss_token: "r", published_count: "2", latest_at: null, following: true },
    { id: "s2", title: "Upcoming", description: null, rss_token: "u", published_count: "0", latest_at: null, following: false },
  ]);
  const shows = await listBrowse(db, "a@x.com");
  assert.deepEqual(db.calls[0].values, ["a@x.com"]);
  assert.match(db.calls[0].text, /max\(e\.published_at\) filter \(where e\.status = 'published'\)/);
  assert.match(db.calls[0].text, /where s\.is_active/);
  assert.doesNotMatch(db.calls[0].text, /having/);
  assert.equal(shows[0].published_count, 2);
  assert.equal(shows[0].following, true);
  assert.equal(shows[1].published_count, 0);
  assert.equal(shows[1].latest_at, null);
});

test("following feed binds the subscriber, caps the limit and rewrites audio URLs", async () => {
  const { listFollowingFeed } = await import("../lib/catalog.ts");
  const db = fakeSql([{ id: "e1", title: "Ep", published_at: null, audio_url: "/api/episodes/e1/audio", show_id: "s1", show_title: "S", rss_token: "r" }]);
  const eps = await listFollowingFeed(db, "a@x.com", 10_000);
  assert.deepEqual(db.calls[0].values, ["a@x.com", 200]);
  assert.match(db.calls[0].text, /subscriber_email/);
  assert.equal(eps[0].audio_url, "/api/episodes/e1/audio?feed=r");
});

test("show detail returns null for an unknown token and only published episodes otherwise", async () => {
  const { getShowByToken } = await import("../lib/catalog.ts");
  assert.equal(await getShowByToken(fakeSql([]), "nope"), null);
  const db = fakeSql([{
    id: "s1", title: "S", description: null, rss_token: "r",
    episode_id: "e1", episode_title: "Ep", published_at: null, audio_url: "/api/episodes/e1/audio", episode_image_url: null,
  }]);
  const detail = await getShowByToken(db, "r");
  assert.equal(db.calls.length, 1);
  assert.deepEqual(db.calls[0].values, ["r"]);
  assert.match(db.calls[0].text, /status = 'published'/);
  assert.equal(detail.episodes[0].audio_url, "/api/episodes/e1/audio?feed=r");
  assert.equal(detail.episodes[0].show_title, "S");
});

test("inactive shows are hidden from browse and from token lookups", async () => {
  const { listBrowse, getShowByToken } = await import("../lib/catalog.ts");
  const db = fakeSql([]);
  await listBrowse(db, "a@x.com");
  assert.match(db.calls[0].text, /s\.is_active/);
  const db2 = fakeSql([]);
  await getShowByToken(db2, "r");
  assert.match(db2.calls[0].text, /is_active/);
});

test("the RSS feed and the browse page only read active shows", () => {
  const { readFileSync } = require("node:fs");
  assert.match(readFileSync("app/feed/[token]/route.ts", "utf8"), /rss_token = \$\{token\} and is_active/);
  assert.match(readFileSync("app/browse/page.tsx", "utf8"), /where s\.is_active/);
  assert.match(readFileSync("app/listen/[token]/page.tsx", "utf8"), /is_active/);
});

test("browse and show detail say whether a show is NEON-official", async () => {
  const { listBrowse, getShowByToken } = await import("../lib/catalog.ts");
  const db = fakeSql([{ id: "s1", title: "T", description: null, rss_token: "r", published_count: "1", latest_at: null, following: false, is_official: true }]);
  const shows = await listBrowse(db, "a@x.com");
  assert.match(db.calls[0].text, /is_official/);
  assert.equal(shows[0].is_official, true);
  const db2 = fakeSql([{ id: "s1", title: "S", description: null, rss_token: "r", is_official: null, episode_id: null }]);
  const detail = await getShowByToken(db2, "r");
  assert.equal(detail.show.is_official, false);
  assert.deepEqual(detail.episodes, []);
});

test("episode rows carry show_is_official so the app can badge the show name", async () => {
  const { listFollowingFeed } = await import("../lib/catalog.ts");
  const db = fakeSql([{ id: "e1", title: "Ep", published_at: null, audio_url: null, show_id: "s1", show_title: "S", rss_token: "r", show_is_official: true }]);
  const eps = await listFollowingFeed(db, "a@x.com");
  assert.match(db.calls[0].text, /show_is_official/);
  assert.equal(eps[0].show_is_official, true);
});
