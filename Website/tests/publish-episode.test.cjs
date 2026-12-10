const test = require("node:test");
const assert = require("node:assert");

const load = () => import("../scripts/publish-episode.mjs");
const FEED = `<rss><channel>\n    <title>X</title>\n    <item>\n      <guid isPermaLink="false">ep-old</guid>\n      <itunes:episode>9</itunes:episode>\n    </item>\n  </channel></rss>`;

test("new episode goes first, numbered after the highest, on the NEON domain", async () => {
  const p = await load();
  assert.equal(p.nextEpisodeNumber(FEED), 10);
  const item = p.buildItem({ show: "s", slug: "2026-12-10-a-b", title: "A & B", description: "d", pubDate: new Date("2026-12-10T12:00:00Z"), guid: "ep-new", length: 5, episode: 10, artExt: ".jpg" });
  const out = p.insertItem(FEED, item, "ep-new");
  assert.ok(out.indexOf("ep-new") < out.indexOf("ep-old"));
  assert.match(out, /https:\/\/www\.needlesslyengineeredonlinenetwork\.com\/s\/episodes\/2026-12-10-a-b\.mp3/);
  assert.match(out, /A &amp; B/);
  assert.doesNotMatch(out, /pawating|pages\.dev/);
});

test("refuses to publish the same guid twice", async () => {
  const p = await load();
  assert.throws(() => p.insertItem(FEED, "<item/>", "ep-old"), /already in the feed/);
});

test("slug is date plus title", async () => {
  const p = await load();
  assert.equal(p.slugify("The Show-Me Session!", new Date("2026-10-30T21:00:00Z")), "2026-10-30-the-show-me-session");
});
