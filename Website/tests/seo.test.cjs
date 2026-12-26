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
  assert.ok(rule.allow.includes("/api/episodes/"));
  for (const p of ["/api/", "/settings", "/login"]) assert.ok(rule.disallow.includes(p), p);
  assert.ok(!rule.disallow.includes("/feed/"));
  assert.equal(r.sitemap, "https://example.test/sitemap.xml");
});

test("sitemap lists public pages and never leaks feed tokens", async () => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";
  const { default: sitemap } = await import("../app/sitemap.ts");
  const urls = (await sitemap()).map((e) => e.url);
  assert.ok(urls.includes("https://example.test/about"));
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
  assert.match(m.openGraph.images[0].url, /^\/art\//);
  assert.match(showDescription({ title: "The Going Rate", description: "" }), /prices podcast/);
  assert.match(showDescription({ title: "Four Season Parenting", description: null }), /field-trip/);
  assert.equal(showDescription({ title: "Unknown", description: " " }), "A podcast on NEON Podcasts.");
  assert.equal(showMetadata(undefined).title, "Show not found · NEON Podcasts");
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

test("every page declares a canonical (no duplicate pages without one)", () => {
  const { readdirSync } = require("node:fs");
  const pages = readdirSync("app", { recursive: true })
    .filter((p) => String(p).endsWith("page.tsx"))
    .map((p) => `app/${p}`);
  assert.ok(pages.length > 20);
  for (const p of pages) {
    const src = readFileSync(p, "utf8");
    // shows/[id] delegates to show-metadata.ts, which sets the canonical.
    const ok = src.includes("canonical") || src.includes("showMetadata");
    assert.ok(ok, `${p} has no canonical`);
  }
});
