// Episodes the app made must reach the feed Apple reads, once each, without
// changing anything already in it.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const legacy = require("../lib/legacy-feeds.ts");
const feed = require("../lib/website-feed.ts");
const { toQuery } = require("../lib/db.ts");
const { createSqliteClient } = require("../lib/db-sqlite.ts");

const RMH = "d2d90acd-7d69-4d19-83b8-3dfaa3236129";
const JANE = "aeb0fde0-2b69-41ea-9a2c-5891af27d59b";
const SITE = "https://www.needlesslyengineeredonlinenetwork.com";
const item = (title, date, guid) => `<item>
      <title>${title}</title>
      <pubDate>${date}</pubDate>
      <enclosure url="${SITE}/rarely-make-history/episodes/${guid}.mp3" length="10" type="audio/mpeg"/>
      <guid isPermaLink="false">${guid}</guid>
    </item>`;
const HAND_MADE = [
  item("Rarely Make History: Sacagawea", "Sun, 20 Dec 2026 12:00:00 -0500", "crew-ep8"),
  item("Rarely Make History: Mary Anning and the Dragon in the Cliffs", "Sat, 12 Dec 2026 12:00:00 -0500", "crew-ep7"),
  item("Rarely Make History: Elizabeth I (1533–1603)", "Sat, 05 Dec 2026 19:35:00 -0500", "crew-ep6"),
  item("Rarely Make History: Hedy Lamarr (1914–2000)", "Sun, 22 Nov 2026 12:00:00 -0500", "crew-ep5"),
  item("Rarely Make History: Mata Hari (1876–1917)", "Sun, 15 Nov 2026 12:00:00 -0500", "crew-ep3"),
];
const page = (items, title = "Rarely Make History") => `<?xml version="1.0"?>
<rss version="2.0"><channel><title>${title}</title>
    ${items.join("\n    ")}
  </channel></rss>`;
const episode = (over = {}) => ({
  id: JANE, title: "Lady Jane Grey and the Nine-Day Crown", show_notes: "Edward VI & Jane <notes>", byte_size: 18674828,
  duration_seconds: 1167, published_at: "2026-12-27T17:00:00.000Z", image_url: null, default_art: "/art/x?episode=1", ...over,
});
const guids = (xml) => [...xml.matchAll(/<guid[^>]*>([^<]+)</g)].map((m) => m[1]);

test("an app-made episode goes on top and every hand-made one stays as it was", () => {
  const out = feed.addWebsiteEpisodes(page(HAND_MADE), "rarely-make-history", [episode()]);
  assert.deepEqual(guids(out), [JANE, "crew-ep8", "crew-ep7", "crew-ep6", "crew-ep5", "crew-ep3"]);
  for (const old of HAND_MADE) assert.ok(out.includes(old));
  assert.match(out, /<title>Rarely Make History: Lady Jane Grey and the Nine-Day Crown<\/title>/);
  assert.match(out, /Edward VI &amp; Jane &lt;notes&gt;/);
  assert.ok(out.includes(`<enclosure url="${SITE}/rarely-make-history/episodes/${JANE}.mp3" length="18674828" type="audio/mpeg"/>`));
  assert.match(out, /<pubDate>Sun, 27 Dec 2026 17:00:00 GMT<\/pubDate>/);
  assert.ok(out.includes(`<itunes:image href="${SITE}/art/x?episode=1"/>`));
  assert.ok(out.trimEnd().endsWith("</channel></rss>"));
});

test("an episode that is in both places is listed once, as the hand-made one", () => {
  const same = page(HAND_MADE);
  assert.equal(feed.addWebsiteEpisodes(same, "rarely-make-history", [episode({ title: "Mary Anning and the Dragon in the Cliffs" })]), same);
  const copied = page([item("Something else", "Sun, 27 Dec 2026 12:00:00 -0500", JANE)]);
  assert.equal(feed.addWebsiteEpisodes(copied, "rarely-make-history", [episode()]), copied);
});

test("an empty hand-made feed still gets the app's episodes", () => {
  assert.deepEqual(guids(feed.addWebsiteEpisodes(page([]), "rarely-make-history", [episode()])), [JANE]);
});

test("only the two shows the app makes are touched", () => {
  assert.equal(feed.websiteFedShowId("rarely-make-history"), RMH);
  assert.ok(feed.websiteFedShowId("never-hurt-a-fly"));
  for (const s of ["501-diamond-hands", "district-daily-dose", "four-season-parenting", "constructor"]) assert.equal(feed.websiteFedShowId(s), null);
});

// The real route against the real database layout.
const source = readFileSync("app/[show]/[...path]/route.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const db = createSqliteClient(":memory:");
let dbDown = false;
const sql = async (strings, ...values) => {
  if (dbDown) throw new Error("database is down");
  return db.all(toQuery(strings, values));
};
const audioCalls = [];
const audio = (method) => async (req, { params }) => {
  audioCalls.push({ method, url: req.url, range: req.headers.get("range"), id: (await params).id });
  return new Response(null, { status: 206 });
};
const routes = {};
new Function("require", "exports", compiled)((name) => ({
  "@/lib/feed-store": { readFeedText: async () => page(HAND_MADE), serveFeedFile: async () => null },
  "@/lib/legacy-feeds": legacy,
  "@/lib/website-feed": feed,
  "@/lib/db": { sql },
  "@/app/api/episodes/[id]/audio/route": { GET: audio("GET"), HEAD: audio("HEAD") },
})[name], routes);

const realFetch = global.fetch;
beforeEach(async () => {
  dbDown = false;
  audioCalls.length = 0;
  global.fetch = async () => new Response("<html></html>", { status: 404 });
  await sql`delete from shows`;
  await sql`insert into shows (id, title, rss_token) values (${RMH}, 'Rarely Make History', 'secrettoken')`;
  await sql`insert into episodes (id, show_id, title, status, audio_url, byte_size, published_at) values (${JANE}, ${RMH}, 'Lady Jane Grey and the Nine-Day Crown', 'published', '/a', 5, '2026-12-27T17:00:00.000Z')`;
  await sql`insert into episodes (id, show_id, title, status, audio_url, byte_size, published_at) values ('b10ba828-d744-4c48-9b16-f2da8424aaa5', ${RMH}, 'Pulled draft', 'draft', '/a', 5, '2026-12-26T17:00:00.000Z')`;
});
afterEach(() => { global.fetch = realFetch; });
const call = (method, path, headers = {}) =>
  routes[method](new Request(`${SITE}/rarely-make-history/${path.join("/")}`, { method, headers }), { params: Promise.resolve({ show: "rarely-make-history", path }) });

test("the live feed lists the published episode, not the draft, keeps the latest 5 and hides the private token", async () => {
  const body = await (await call("GET", ["feed.xml"])).text();
  assert.deepEqual(guids(body), [JANE, "crew-ep8", "crew-ep7", "crew-ep6", "crew-ep5"]);
  assert.doesNotMatch(body, /secrettoken|Pulled draft/);
});

test("a database error answers 502, so apps keep the feed they have", async () => {
  dbDown = true;
  const error = console.error;
  console.error = () => {};
  try { assert.equal((await call("GET", ["feed.xml"])).status, 502); } finally { console.error = error; }
});

test("the episode's audio address works for GET and HEAD with Range, and not for drafts", async () => {
  assert.equal((await call("GET", ["episodes", `${JANE}.mp3`], { range: "bytes=0-1" })).status, 206);
  assert.equal((await call("HEAD", ["episodes", `${JANE}.mp3`])).status, 206);
  assert.deepEqual(audioCalls.map((c) => [c.method, c.id, c.range, new URL(c.url).searchParams.get("feed")]), [["GET", JANE, "bytes=0-1", "secrettoken"], ["HEAD", JANE, null, "secrettoken"]]);
  assert.equal((await call("GET", ["episodes", "b10ba828-d744-4c48-9b16-f2da8424aaa5.mp3"])).status, 404);
});
