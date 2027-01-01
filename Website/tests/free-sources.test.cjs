// Synthetic source fixtures must not perform real DNS lookups.
const dnsMock = require("node:dns/promises");
const { mock: sourceMock, after: afterSourceTests } = require("node:test");
const { syncBuiltinESMExports } = require("node:module");
sourceMock.method(dnsMock, "lookup", async () => [{ address: "93.184.216.34", family: 4 }]);
syncBuiltinESMExports();
afterSourceTests(() => { sourceMock.restoreAll(); syncBuiltinESMExports(); });
const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const src = require("../lib/free-sources.ts");
const { useDriver } = require("../lib/db.ts");
const { createSqliteClient } = require("../lib/db-sqlite.ts");
const { setSettings } = require("../lib/settings.ts");

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const today = new Date().toUTCString();
const item = (title, link, date = today, desc = "") => `<item><title><![CDATA[${title}]]></title><link>${link}</link><pubDate>${date}</pubDate><description>${desc}</description></item>`;
const feed = (...items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>F</title><link>https://x.test</link>${items.join("")}</channel></rss>`;
const page = (text) => `<html><head><title>t</title></head><body><nav><p>Menu menu menu menu menu menu menu menu menu menu</p></nav><article><p>${text}</p><p>Share</p></article></body></html>`;

test("a feed gives its headlines, clean, and leaves out what it can't use", () => {
  const got = src.parseFeed(feed(
    item("Senate passes bill &amp; leaves", "https://news.test/a?utm_source=rss", "Tue, 29 Dec 2026 07:28:58 -0500", "&lt;p&gt;It passed 82 to 14.&lt;/p&gt;"),
    item("No date", "https://news.test/b", "soon"),
    item("Not a web page", "javascript:alert(1)"),
  ), "News");
  assert.deepEqual(got, [{ title: "Senate passes bill & leaves", url: "https://news.test/a", from: "News", date: "2026-12-29T12:28:58.000Z", summary: "It passed 82 to 14." }]);
});

test("a show reads the feeds that fit it", () => {
  assert.deepEqual(src.topicsOf("A daily news program centered on the USA"), ["general"]);
  assert.ok(src.topicsOf("Statements by US senators on news shows").includes("politics"));
  assert.ok(src.topicsOf("A robot trying to beat the S&P 500").includes("markets"));
  assert.deepEqual(src.topicsOf("Sports Card Trends. The card market"), ["cards", "sports"]);
});

test("a site's rules for everyone are kept", () => {
  const robots = "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\nAllow: /private/open\nDisallow: /*.pdf$";
  assert.equal(src.allowedBy(robots, "/2026/story"), true);
  assert.equal(src.allowedBy(robots, "/private/x"), false);
  assert.equal(src.allowedBy(robots, "/private/open/x"), true);
  assert.equal(src.allowedBy(robots, "/a/b.pdf"), false);
  assert.equal(src.allowedBy("User-agent: A\nUser-agent: *\nDisallow: /", "/x"), false);
  assert.equal(src.allowedBy("", "/x"), true);
});

test("old and repeated headlines are left out, and a silent feed doesn't stop the rest", async () => {
  const urls = [];
  const got = await src.headlines(["politics"], 3, async (url) => {
    urls.push(url);
    if (url.includes("npr")) throw new Error("down");
    return new Response(feed(item("New", "https://news.test/new"), item("Old", "https://news.test/old", "Tue, 01 Dec 2020 07:28:58 -0500")));
  });
  assert.ok(urls.length > 3);
  assert.deepEqual(got.map((h) => h.title), ["New"]);
});

test("a page that may not be opened, or has no article, keeps its summary", async () => {
  const h = (url) => ({ title: "T", url, from: "News", date: "2026-12-29T00:00:00.000Z", summary: "Short summary." });
  const long = "The governor declared an emergency in all 21 counties on Sunday. ".repeat(6);
  const opened = [];
  const docs = await src.readPages([h("https://a.test/story"), h("https://b.test/story")], async (url) => {
    opened.push(url);
    if (url === "https://b.test/robots.txt") return new Response("User-agent: *\nDisallow: /");
    if (url.endsWith("robots.txt")) return new Response("", { status: 404 });
    return new Response(page(long));
  });
  assert.match(docs[0].text, /all 21 counties/);
  assert.doesNotMatch(docs[0].text, /Menu|Share/);
  assert.equal(docs[1].text, "Short summary.");
  assert.ok(!opened.includes("https://b.test/story"));
});

test("rare words decide which headlines match a script", () => {
  const h = (title) => ({ title, url: `https://n.test/${title.length}`, from: "N", date: "", summary: "" });
  const all = [h("President speaks about economy"), h("President visits Sloviansk"), h("President and lobster")];
  assert.equal(src.matching(all, "The president went to Sloviansk.", 1)[0].title, "President visits Sloviansk");
});

test("notes keep only real sources, numbered as listed", async () => {
  const { citedOnly } = await import("../lib/research.ts");
  const docs = [1, 2, 3].map((n) => ({ title: `D${n}`, url: `https://d.test/${n}` }));
  const out = citedOnly("- A [3]\n- B [1, 3]\n- C [9]", docs);
  assert.equal(out.notes, "- A [1]\n- B [2][1]\n- C");
  assert.deepEqual(out.sources.map((s) => s.url), ["https://d.test/3", "https://d.test/1"]);
});

test("a news look-up reads free pages, and asks DeepSeek, no paid search", async () => {
  const { lookUpTopics } = await import("../lib/research.ts");
  const { FREE_WRITER } = await import("../lib/free-models.ts");
  useDriver(createSqliteClient(":memory:"));
  await setSettings({ llm_provider: "openrouter", openrouter_api_key: "k", openrouter_model: FREE_WRITER });
  const models = [];
  const paid = [];
  globalThis.fetch = async (url, init) => {
    url = String(url);
    if (url.includes("openrouter.ai")) {
      const body = JSON.parse(init.body);
      models.push(body.model);
      if (body.plugins || body.tools) paid.push(body);
      const [{ content: system }, { content: user }] = body.messages;
      const say = (content) => Response.json({ choices: [{ message: { content } }] });
      if (/You choose what/.test(system)) return say('{"open":[1],"wikipedia":["Nor\'easter"]}');
      if (/plans the episode/.test(system)) return say("STORY: Storm hits New Jersey [1]\nSTORY: Bill passes [2]\nSTORY: Third [2]");
      assert.match(user, /all 21 counties/);
      assert.match(user, /Wikipedia: Nor'easter/);
      return say("- The governor declared an emergency in all 21 counties [1]\n- Storms like this are common [2]");
    }
    if (url.includes("wikipedia.org")) return Response.json({ query: { pages: { 1: { title: "Nor'easter", extract: "A storm.", fullurl: "https://en.wikipedia.org/wiki/Nor%27easter" } } } });
    if (url.endsWith("robots.txt")) return new Response("", { status: 404 });
    if (url.startsWith("https://news.test/")) return new Response(page("The governor declared an emergency in all 21 counties on Sunday. ".repeat(6)));
    return new Response(feed(item("Storm hits New Jersey", "https://news.test/storm"), item("Bill passes", "https://news.test/bill")));
  };
  const found = await lookUpTopics({ showTitle: "5W USA", showDescription: "A daily news program", brief: "today's news", today: "2026-12-29", timezone: "America/New_York" }, { minutes: 20 });
  assert.equal(found.lookUps, 4);
  assert.match(found.notes, /all 21 counties \[1\]/);
  assert.match(found.notes, /\[1\] .*Storm hits New Jersey: https:\/\/news\.test\/storm/);
  assert.equal(models.length, 1 + 3 * 2);
  assert.ok(models.every((m) => m === "deepseek/deepseek-v4.1-flash"));
  assert.equal(paid.length, 0, "no paid web search");
});

test("a story from the past is read from Wikipedia, and nothing found stops the look-up", async () => {
  const { lookUp } = await import("../lib/research.ts");
  const args = { showTitle: "Rarely Make History", showDescription: "One woman per episode", brief: "The true story of Grace Fryer", past: true, today: "2026-12-29", timezone: "UTC" };
  let found = true;
  const urls = [];
  globalThis.fetch = async (url, init) => {
    url = String(url);
    urls.push(url);
    if (url.includes("openrouter.ai")) {
      const [{ content: system }] = JSON.parse(init.body).messages;
      return Response.json({ choices: [{ message: { content: /You choose what/.test(system) ? '{"wikipedia":["Grace Fryer"]}' : "- Born 1899 [1]" } }] });
    }
    return Response.json(found ? { query: { pages: { 1: { title: "Grace Fryer", extract: "Born 1899.", fullurl: "https://en.wikipedia.org/wiki/Grace_Fryer" } } } } : {});
  };
  assert.deepEqual((await lookUp(args)).sources, [{ url: "https://en.wikipedia.org/wiki/Grace_Fryer", title: "Wikipedia: Grace Fryer" }]);
  assert.ok(urls.every((u) => /openrouter\.ai|wikipedia\.org/.test(u)), "no news feeds for a past story");
  found = false;
  await assert.rejects(lookUp(args), /no news feed or article answered/);
});

test("the crew's own check reads other reports than the writer had, for free", async () => {
  const { runCrew } = await import("../lib/council-runner.ts");
  const bodies = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    return Response.json({ choices: [{ message: { content: /Look for mistakes/.test(body.messages[0].content) ? "The script says 20 counties, but it was 21 [1]" : '{"notes":[]}' } }] });
  };
  globalThis.fetch = async (url) => {
    url = String(url);
    if (url.endsWith("robots.txt")) return new Response("", { status: 404 });
    if (url.startsWith("https://news.test/")) return new Response(page("The governor declared an emergency in all 21 counties on Sunday. ".repeat(6)));
    return new Response(feed(item("Storm emergency in Jersey counties", "https://news.test/other"), item("Storm emergency Jersey", "https://news.test/had")));
  };
  const trace = { datekeeper: [], members: [], rebuttals: [] };
  await runCrew({ script: "The Jersey storm emergency covers 20 counties. NYSE politics.", title: "x", briefing: "https://news.test/had", apiKey: "k", fetchImpl, independentLookup: true, trace });
  assert.ok(bodies.every((b) => b.model.endsWith(":free") && !b.plugins));
  assert.doesNotMatch(bodies[0].messages[1].content, /news\.test\/had/);
  assert.deepEqual(trace.evidence.sources, [{ url: "https://news.test/other", title: trace.evidence.sources[0].title }]);
});
