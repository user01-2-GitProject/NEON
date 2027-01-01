const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const lib = require("../lib/legacy-feeds.ts");

const source = readFileSync("app/[show]/[...path]/route.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const exportsObj = {};
new Function("require", "exports", compiled)((name) => {
  if (name === "@/lib/feed-store") return { readFeedText: async () => null, serveFeedFile: async () => null };
  if (name === "@/lib/website-feed") return { ...require("../lib/website-feed.ts"), websiteFedShowId: () => null, websiteAudio: async () => null };
  if (name === "@/lib/db") return { sql: async () => [] };
  if (name === "@/lib/show-slug") return require("../lib/show-slug.ts");
  if (name === "@/app/feed/[token]/route") return { GET: async () => new Response("token feed", { status: 200 }) };
  if (name === "@/app/api/episodes/[id]/audio/route") return {};
  assert.equal(name, "@/lib/legacy-feeds");
  return lib;
}, exportsObj);
const { GET, HEAD } = exportsObj;

const realFetch = global.fetch;
afterEach(() => { global.fetch = realFetch; });
const call = (fn, show, path, headers = {}) =>
  fn(new Request(`https://www.needlesslyengineeredonlinenetwork.com/${show}/${path.join("/")}`, { headers }), { params: Promise.resolve({ show, path }) });

const FEED = `<?xml version="1.0"?><rss version="2.0"><channel>
<itunes:image href="https://neon.pawating.com/four-season-parenting/cover.jpg"/>
<item><enclosure url="https://neon.pawating.com/four-season-parenting/episodes/ep15.mp3" length="10" type="audio/mpeg"/>
<guid isPermaLink="false">crew-ep15-2026-12-01-four-season-parenting</guid>
<link>https://neon.pawating.com/four-season-parenting/</link></item></channel></rss>`;

test("seven legacy shows are recognised", () => {
  assert.equal(lib.LEGACY_SHOWS.length, 7);
  for (const s of ["the-going-rate", "district-daily-dose", "501-diamond-hands", "never-hurt-a-fly", "rarely-make-history", "four-season-parenting", "unsuspected-killers"]) {
    assert.ok(lib.isLegacyShow(s), s);
  }
  assert.equal(lib.isLegacyShow("shows"), false);
});

test("isLegacyPublicPath only opens paths under a legacy show", () => {
  assert.equal(lib.isLegacyPublicPath("/district-daily-dose/feed.xml"), true);
  assert.equal(lib.isLegacyPublicPath("/district-daily-dose/episodes/a.mp3"), true);
  assert.equal(lib.isLegacyPublicPath("/district-daily-dose"), false);
  assert.equal(lib.isLegacyPublicPath("/settings/feed.xml"), false);
  assert.equal(lib.isLegacyPublicPath("/district-daily-dose-x/feed.xml"), false);
});

test("legacyUpstreamUrl rejects traversal and unknown shows", () => {
  assert.equal(lib.legacyUpstreamUrl("the-going-rate", ["feed.xml"]), "https://neon-feeds.pages.dev/the-going-rate/feed.xml");
  assert.equal(lib.legacyUpstreamUrl("the-going-rate", ["..", "x"]), null);
  assert.equal(lib.legacyUpstreamUrl("the-going-rate", ["a..b"]), null);
  assert.equal(lib.legacyUpstreamUrl("the-going-rate", []), null);
  assert.equal(lib.legacyUpstreamUrl("nope", ["feed.xml"]), null);
});

test("rewriteLegacyFeed moves every upstream URL to our domain and keeps GUIDs", () => {
  const out = lib.rewriteLegacyFeed(FEED);
  assert.doesNotMatch(out, /neon\.pawating\.com/);
  assert.match(out, /url="https:\/\/www\.needlesslyengineeredonlinenetwork\.com\/four-season-parenting\/episodes\/ep15\.mp3"/);
  assert.match(out, /<guid isPermaLink="false">crew-ep15-2026-12-01-four-season-parenting<\/guid>/);
});

test("GET feed.xml proxies and rewrites the upstream feed", async () => {
  let asked;
  global.fetch = async (url) => { asked = url; return new Response(FEED, { headers: { "content-type": "application/xml" } }); };
  const res = await call(GET, "four-season-parenting", ["feed.xml"]);
  assert.equal(asked, "https://neon-feeds.pages.dev/four-season-parenting/feed.xml");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/xml/);
  const body = await res.text();
  assert.doesNotMatch(body, /pawating/);
  assert.match(body, /crew-ep15-2026-12-01-four-season-parenting/);
});

test("HTML fallback from upstream becomes a 404 (unsuspected-killers has no feed)", async () => {
  global.fetch = async () => new Response("<!DOCTYPE html><html></html>", { headers: { "content-type": "text/html" } });
  assert.equal((await call(GET, "unsuspected-killers", ["feed.xml"])).status, 404);
  assert.equal((await call(GET, "unsuspected-killers", ["episodes", "a.mp3"])).status, 404);
});

test("unknown show is 404 without touching upstream", async () => {
  global.fetch = async () => { throw new Error("should not fetch"); };
  assert.equal((await call(GET, "not-a-show", ["feed.xml"])).status, 404);
});

test("audio is streamed with Range passed through", async () => {
  let sentRange;
  global.fetch = async (_url, init) => {
    sentRange = new Headers(init.headers).get("range");
    return new Response("abc", { status: 206, headers: { "content-type": "audio/mpeg", "content-range": "bytes 0-2/10", "accept-ranges": "bytes" } });
  };
  const res = await call(GET, "district-daily-dose", ["episodes", "ep43.mp3"], { range: "bytes=0-2" });
  assert.equal(sentRange, "bytes=0-2");
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-range"), "bytes 0-2/10");
  assert.equal(await res.text(), "abc");
});

test("HEAD returns headers without a body; upstream failure is 502", async () => {
  global.fetch = async () => new Response(null, { headers: { "content-type": "audio/mpeg", "content-length": "10" } });
  const head = await call(HEAD, "district-daily-dose", ["episodes", "ep43.mp3"]);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), "10");
  global.fetch = async () => { throw new Error("down"); };
  assert.equal((await call(GET, "district-daily-dose", ["feed.xml"])).status, 502);
});

test("capLegacyFeed keeps latest 5 items for capped shows only", () => {
  const items = Array.from({ length: 8 }, (_, i) => `<item><guid>ep${8 - i}</guid></item>`).join("");
  const feed = `<rss><channel>${items}</channel></rss>`;
  const capped = lib.capLegacyFeed(feed, "501-diamond-hands");
  assert.equal((capped.match(/<item>/g) || []).length, 5);
  assert.match(capped, /ep8/);
  assert.doesNotMatch(capped, /ep3/);
  assert.equal(lib.capLegacyFeed(feed, "never-hurt-a-fly"), feed);
});
