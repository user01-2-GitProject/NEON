const { test } = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");


test("robots allows the site, hides private areas, and points at the sitemap", async () => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://example.test/";
  const { default: robots } = await import("../app/robots.ts");
  const r = robots();
  const rule = r.rules[0];
  assert.ok(rule.allow.includes("/"));
  assert.ok(rule.allow.includes("/api/episodes/*/audio"));
  // Transcripts say noindex themselves, so Google must be able to open them.
  assert.ok(rule.allow.includes("/api/episodes/*/script"));
  // Metricool and other schedulers fetch homepage clips. /api/ is otherwise closed.
  assert.ok(rule.allow.includes("/api/clips/"));
  assert.ok(rule.allow.includes("/clips/"));
  assert.deepEqual(rule.disallow, ["/api/"]);
  assert.equal(r.sitemap, "https://example.test/sitemap.xml");
});

// Google must be able to open these to see that they ask not to be listed.
// Blocked and noindexed at once, they turn up as "Indexed, though blocked".
test("sign-in and account pages say noindex instead of being blocked", () => {
  for (const p of ["login", "subscriptions", "settings", "profile", "mobile-connect", "shows/new", "admin", "voices", "fact-check", "email-choices"]) {
    assert.match(readFileSync(`app/${p}/page.tsx`, "utf8"), /robots: \{ index: false \}/, p);
  }
});

test("addresses from the old website lead to the page that replaced them", async () => {
  const { default: config } = await import("../next.config.mjs");
  const to = new Map((await config.redirects()).map((r) => [r.source, r]));
  const { GENRES } = await import("../lib/genres.ts");
  for (const r of to.values()) {
    // These two shows may get their own pages back, so only they are temporary.
    assert.equal(r.permanent, !/^(\/shows)?\/(the-going-rate|unsuspected-killers)$/.test(r.source), r.source);
    assert.ok(!to.has(r.destination), `${r.source} takes two hops`);
  }
  for (const p of ["/money", "/business", "/culture"]) {
    assert.ok(GENRES.some((g) => `/${g.slug}` === to.get(p).destination), p);
  }
  assert.equal(to.get("/shows/rarely-make-history").destination, "/shows/d2d90acd-7d69-4d19-83b8-3dfaa3236129");
  assert.equal(to.get("/feed-the-going-rate.xml").destination, "/the-going-rate/feed.xml");
  assert.equal(to.get("/shows/the-going-rate").destination, "/news");
  assert.equal(to.get("/archive").destination, "/browse");
  for (const p of ["/opinion", "/home-and-garden"]) {
    assert.equal(to.get(p).destination, "/browse");
    assert.ok(!GENRES.some((g) => `/${g.slug}` === p), `${p} is a live section again`);
  }
  // Every old show name works with and without /shows, and its feed is left alone.
  const { LEGACY_SHOWS } = await import("../lib/legacy-feeds.ts");
  for (const show of LEGACY_SHOWS) {
    assert.ok(to.has(`/${show}`), show);
    assert.equal(to.get(`/${show}`).destination, to.get(`/shows/${show}`).destination, show);
    assert.ok(!to.has(`/${show}/feed.xml`), show);
  }
  assert.ok([...to.keys()].every((source) => !source.includes(":") && !source.includes("*")));
  assert.ok(GENRES.some((g) => `/${g.slug}` === to.get("/unsuspected-killers").destination));
});

test("the 5W page names one address for itself", () => {
  assert.match(readFileSync("public/5w.html", "utf8"), /<link rel="canonical" href="https:\/\/needlesslyengineeredonlinenetwork\.com\/5w" \/>/);
  // Its links, and links to it, use the address Google is told to list.
  assert.doesNotMatch(readFileSync("public/5w.html", "utf8"), /href="https:\/\/www\.needlesslyengineeredonlinenetwork\.com/);
  assert.doesNotMatch(readFileSync("app/atlas/page.tsx", "utf8"), /href="\/5W"/);
});

test("the show page never hands out audio addresses that need a sign-in", () => {
  const page = readFileSync("app/shows/[id]/page.tsx", "utf8");
  assert.match(page, /e\.status === "published" \? \{ \.\.\.e, audio_url: publicAudioPath\(e\.audio_url, show\.rss_token\) \} : e/);
  assert.doesNotMatch(page, /initialEpisodes=\{episodes\}/);
});

test("sitemap lists public pages and never leaks feed tokens", async () => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";
  const { default: sitemap } = await import("../app/sitemap.ts");
  const urls = (await sitemap()).map((e) => e.url);
  assert.ok(urls.includes("https://example.test/about"));
  for (const p of ["/5w", "/plans", "/ask", "/forum"]) assert.ok(urls.includes(`https://example.test${p}`), p);
  for (const u of urls) assert.doesNotMatch(u, /\/(money|business)\b/);
  for (const u of urls) assert.doesNotMatch(u, /\/listen\//);
  for (const u of urls) assert.doesNotMatch(u, /\/(api|settings|login|feed)\b/);
});

test("show metadata uses the show's own description, then archived copy, then a default", async () => {
  const { showMetadata, showDescription } = await import("../app/shows/[id]/show-metadata.ts");
  const id = "3f2a9c1e-0000-4000-8000-000000000001";
  const m = showMetadata({ id, title: "My Show", description: "Hello", image_url: null });
  assert.equal(m.description, "Hello");
  assert.equal(m.openGraph.title, "My Show · NEON Podcasts");
  assert.equal(m.twitter.card, "summary_large_image");
  assert.match(m.openGraph.images[0].url, /^\/share-art\/show\/3f2a9c1e-0000-4000-8000-000000000001\/card\.jpg\?v=/);
  assert.match(m.alternates.types["application/json+oembed"], /\/oembed\?url=https%3A%2F%2F[^&]+%2Fshows%2F3f2a9c1e/);
  assert.match(showDescription({ title: "The Going Rate", description: "" }), /prices podcast/);
  assert.match(showDescription({ title: "Four Season Parenting", description: null }), /field-trip/);
  assert.equal(showDescription({ title: "Unknown", description: " " }), "A podcast on NEON Podcasts.");
  assert.equal(showMetadata(undefined).title, "Show not found · NEON Podcasts");
  const hidden = showMetadata({ id: "x", title: "Secret name", is_active: false });
  assert.doesNotMatch(JSON.stringify(hidden), /Secret name/);
});

test("layout has metadataBase, OG/Twitter image, and the current circle-N apple icon", () => {
  const layout = readFileSync("app/layout.tsx", "utf8");
  assert.match(layout, /metadataBase/);
  assert.match(layout, /\/og-image\.png/);
  assert.match(layout, /\/apple-touch-icon\.png/);
  assert.ok(existsSync("public/og-image.png"));
  assert.ok(existsSync("public/apple-touch-icon.png"));
});

test("middleware lets crawlers reach robots, sitemap, og image and /about", () => {
  const mw = readFileSync("middleware.ts", "utf8");
  for (const p of ["/about", "/robots.txt", "/sitemap.xml", "/og-image.png"]) assert.ok(mw.includes(`"${p}"`), p);
});
