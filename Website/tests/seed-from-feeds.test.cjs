const { test } = require("node:test");
const assert = require("node:assert/strict");

const FEED = `<?xml version="1.0"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
<title>District Daily Dose</title><description><![CDATA[DC sports & more]]></description>
<itunes:image href="https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/show-cover.jpg"/>
<item><title>Ep 48: The Sawbuck</title><guid isPermaLink="false">crew-ep48-2026-12-06-ddd</guid>
<description>It&apos;s Sunday</description><pubDate>Sun, 06 Dec 2026 12:00:00 GMT</pubDate>
<enclosure url="https://neon.pawating.com/district-daily-dose/episodes/ep48.mp3" length="1234" type="audio/mpeg"/>
<itunes:duration>05:10</itunes:duration></item>
<item><title>Ep 47</title><guid>crew-ep47</guid><pubDate>Sat, 05 Dec 2026 12:00:00 +0000</pubDate>
<enclosure url="https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/episodes/ep47.mp3" length="99" type="audio/mpeg"/></item>
</channel></rss>`;

test("parses a network feed and seeds it into the D1 schema", async () => {
  const seed = await import("../scripts/seed-from-feeds.ts");
  const feed = seed.parseFeed(FEED);
  assert.equal(feed.title, "District Daily Dose");
  assert.equal(feed.description, "DC sports & more");
  assert.equal(feed.items.length, 2);
  assert.equal(feed.items[0].guid, "crew-ep48-2026-12-06-ddd");
  assert.equal(feed.items[0].description, "It's Sunday");
  assert.equal(feed.items[0].durationSeconds, 310);
  assert.equal(feed.items[0].pubDate, "2026-12-06T12:00:00.000Z");
  assert.equal(seed.localPath(feed.items[0].enclosureUrl, "district-daily-dose"), "/district-daily-dose/episodes/ep48.mp3");

  const { DatabaseSync } = require("node:sqlite");
  const { d1Migrations } = await import("../lib/db-sqlite.ts");
  const db = new DatabaseSync(":memory:");
  for (const m of d1Migrations()) db.exec(m);
  const sql = seed.seedSql("district-daily-dose", feed);
  db.exec(sql);
  db.exec(sql); // idempotent
  assert.equal(db.prepare("select count(*) n from shows").get().n, 1);
  const eps = db.prepare("select title, audio_url, status, guid from episodes order by published_at desc").all();
  assert.equal(eps.length, 2);
  assert.equal(eps[0].audio_url, "https://www.needlesslyengineeredonlinenetwork.com/district-daily-dose/episodes/ep48.mp3");
  assert.equal(eps[0].status, "published");
  const show = db.prepare("select slug, is_official, image_url from shows").get();
  assert.deepEqual({ ...show }, { slug: "district-daily-dose", is_official: 1, image_url: "/district-daily-dose/show-cover.jpg" });
});
