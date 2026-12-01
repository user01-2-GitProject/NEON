// @ts-ignore -- This project does not include Node's type declarations.
import test from "node:test";
// @ts-ignore -- This project does not include Node's type declarations.
import assert from "node:assert/strict";
// @ts-ignore -- Node's strip-types runner requires this .ts extension.
import { fetchShow, parseFeed, plainText } from "./rss.ts";

const feed = (items: string, channel = "") =>
  `<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>Show</title><description>About</description><itunes:image href="https://host/cover.jpg"/>${channel}${items}</channel></rss>`;

test("multiple items are sorted newest first and items without audio are skipped", () => {
  const xml = feed(`
    <item><title>Old</title><guid isPermaLink="false">old-id</guid><pubDate>Fri, 20 Nov 2026 12:00:00 GMT</pubDate><enclosure url="https://host/old.mp3" length="123" type="audio/aac"/><itunes:duration>1520</itunes:duration></item>
    <item><title>Ignored</title><pubDate>Sat, 21 Nov 2026 13:00:00 GMT</pubDate></item>
    <item><title>New</title><guid>new-id</guid><pubDate>Sat, 21 Nov 2026 12:00:00 GMT</pubDate><enclosure url="https://host/new.mp3" length="456" type="audio/mpeg"/><itunes:duration>25:20</itunes:duration></item>
  `);
  const show = parseFeed(xml, "https://host/feed");
  assert.equal(show.feedUrl, "https://host/feed");
  assert.equal(show.title, "Show");
  assert.equal(show.description, "About");
  assert.equal(show.imageUrl, "https://host/cover.jpg");
  assert.deepEqual(show.episodes.map((episode) => episode.id), ["new-id", "old-id"]);
  assert.equal(show.episodes[0].durationSeconds, 1520);
  assert.equal(show.episodes[0].publishedAt, "2026-11-21T12:00:00.000Z");
  assert.equal(show.episodes[1].audioType, "audio/aac");
  assert.equal(show.episodes[1].byteSize, 123);
});

test("a single item is parsed as an episode", () => {
  const show = parseFeed(feed('<item><title>Only</title><pubDate>Sat, 21 Nov 2026 12:00:00 GMT</pubDate><enclosure url="https://host/only.mp3"/></item>'), "feed-url");
  assert.equal(show.episodes.length, 1);
  assert.equal(show.episodes[0].title, "Only");
  assert.equal(show.episodes[0].audioType, "audio/mpeg");
  assert.equal(show.episodes[0].byteSize, 0);
  assert.equal(show.episodes[0].durationSeconds, null);
});

test("zero items produces an empty episode list", () => {
  assert.deepEqual(parseFeed(feed(""), "feed-url").episodes, []);
});

test("entities are decoded in text and attributes", () => {
  const show = parseFeed(feed('<item><title>Rock &amp; Roll &lt;Live&gt; &apos;26</title><description>A &amp; B</description><enclosure url="https://host/audio?a=1&amp;b=2" length="oops"/></item>', '<title>Extra &amp; Info</title>'), "feed-url");
  assert.equal(show.episodes[0].title, "Rock & Roll <Live> '26");
  assert.equal(show.episodes[0].notes, "A & B");
  assert.equal(show.episodes[0].audioUrl, "https://host/audio?a=1&b=2");
  assert.equal(show.episodes[0].byteSize, 0);
});

test("HH:MM:SS duration converts to seconds", () => {
  const show = parseFeed(feed('<item><enclosure url="https://host/audio"/><itunes:duration>01:02:03</itunes:duration></item>'), "feed-url");
  assert.equal(show.episodes[0].durationSeconds, 3723);
});

test("missing guid falls back to the enclosure URL", () => {
  const show = parseFeed(feed('<item><enclosure url="https://host/audio"/></item>'), "feed-url");
  assert.equal(show.episodes[0].id, "https://host/audio");
});

test("invalid XML or missing channel is not a podcast feed", () => {
  assert.throws(() => parseFeed("<rss><channel></rss>", "feed-url"), { message: "Not a podcast feed" });
  assert.throws(() => parseFeed("<rss></rss>", "feed-url"), { message: "Not a podcast feed" });
});

test("fetchShow parses successful responses and includes the status on failure", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(feed(""), { status: 200 });
    assert.equal((await fetchShow("https://host/feed")).feedUrl, "https://host/feed");
    globalThis.fetch = async () => new Response("missing", { status: 404 });
    await assert.rejects(fetchShow("https://host/feed"), /404/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("HTML episode notes from other hosts become plain text", () => {
  assert.equal(plainText("Line one.<br/><br/>Line <b>two</b>&nbsp;here.<p>Three</p>"), "Line one.\n\nLine two here.Three");
  const show = parseFeed(
    feed('<item><description>Hi &lt;br/&gt;there</description><enclosure url="https://host/a"/></item>'),
    "feed-url",
  );
  assert.equal(show.episodes[0].notes, "Hi \nthere");
});
