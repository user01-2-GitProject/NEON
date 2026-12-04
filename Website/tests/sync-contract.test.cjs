const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const repo = path.resolve(__dirname, "../..");
const read = (p) => fs.readFileSync(path.join(repo, p), "utf8");

function extractObjectBlock(src, anchor) {
  const i = src.indexOf(anchor);
  assert.ok(i >= 0, `missing anchor: ${anchor}`);
  const start = src.indexOf("{", i);
  assert.ok(start >= 0, `missing { after ${anchor}`);
  let depth = 0;
  for (let j = start; j < src.length; j++) {
    const ch = src[j];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return src.slice(start, j + 1);
    }
  }
  throw new Error(`unclosed object for ${anchor}`);
}

function keysFromTypeBlock(block) {
  return [...block.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\??\s*:/gm)].map((m) => m[1]);
}

function cssVars(block) {
  const out = {};
  for (const m of block.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

test("045 sync contract: browse/rails API shapes match mobile expectations", () => {
  const mobileApi = read("MobileApp/lib/api.ts");
  const mobileHome = read("MobileApp/lib/home.ts");
  const catalog = read("Website/lib/catalog.ts");
  const rails = read("Website/lib/home-rails.ts");

  const browseMobile = keysFromTypeBlock(extractObjectBlock(mobileApi, "export type BrowseShow = {"));
  const browseWeb = keysFromTypeBlock(extractObjectBlock(catalog, "export type BrowseShow = {"));
  for (const k of browseMobile) assert.ok(browseWeb.includes(k), `BrowseShow missing on website: ${k}`);

  const feedMobile = keysFromTypeBlock(extractObjectBlock(mobileApi, "export type FeedEpisode = {"));
  const feedWeb = keysFromTypeBlock(extractObjectBlock(catalog, "export type FeedEpisode = {"));
  for (const k of feedMobile) assert.ok(feedWeb.includes(k), `FeedEpisode missing on website: ${k}`);

  const railShowMobile = keysFromTypeBlock(extractObjectBlock(mobileHome, "export type HomeShow = {"));
  const railShowWeb = keysFromTypeBlock(extractObjectBlock(rails, "export type RailShow = {"));
  for (const k of railShowMobile) assert.ok(railShowWeb.includes(k), `RailShow missing on website: ${k}`);

  const railEpMobile = keysFromTypeBlock(extractObjectBlock(mobileHome, "export type HomeEpisode = {"));
  const railEpWeb = keysFromTypeBlock(extractObjectBlock(rails, "export type RailEpisode = {"));
  for (const k of railEpMobile) assert.ok(railEpWeb.includes(k), `RailEpisode missing on website: ${k}`);

  const railsMobile = keysFromTypeBlock(extractObjectBlock(mobileHome, "export type HomeRails = {"));
  const railsWeb = keysFromTypeBlock(extractObjectBlock(rails, "export type HomeRails = {"));
  for (const k of railsMobile) assert.ok(railsWeb.includes(k), `HomeRails missing on website: ${k}`);
});

test("046 sync contract: brand color tokens match website and mobile themes", () => {
  const css = read("Website/app/globals.css");
  const mobileTheme = read("MobileApp/lib/theme.ts");

  const light = cssVars(extractObjectBlock(css, ':root[data-theme="light"] {'));
  const dark = cssVars(extractObjectBlock(css, ':root[data-theme="dark"] {'));

  const tokenMap = {
    bg: "bg",
    accent: "accent",
    hairline: "hairline",
    text: "text",
    heading: "heading",
    muted: "muted",
    border: "border",
    danger: "danger",
  };

  for (const [mobileKey, cssKey] of Object.entries(tokenMap)) {
    for (const mode of ["light", "dark"]) {
      const cssVal = (mode === "light" ? light : dark)[cssKey];
      assert.ok(cssVal, `missing website --${cssKey} in ${mode}`);
      const rx = new RegExp(`${mode}:\\s*\\{[\\s\\S]*?\\b${mobileKey}:\\s*\"([^\"]+)\"`, "m");
      const m = mobileTheme.match(rx);
      assert.ok(m, `missing mobile ${mode}.${mobileKey}`);
      assert.equal(m[1].toUpperCase(), cssVal.toUpperCase(), `${mode} token drift: ${mobileKey} vs --${cssKey}`);
    }
  }

  // Brand anchors shared by both.
  assert.equal(light.hairline.toUpperCase(), "#A8895E");
  assert.equal(dark.hairline.toUpperCase(), "#A8895E");
  assert.equal(light.cream.toUpperCase(), "#F9F2E2");
  assert.equal(dark.navy.toUpperCase(), "#183341");
});

test("047 sync contract: shared brand image hashes match", () => {
  const webDir = path.join(repo, "Website/public/brand");
  const mobileDir = path.join(repo, "MobileApp/assets/brand");
  const shared = [
    "ALneonicon.jpg",
    "NEONspelledout.png",
    "n-removebg-preview.png",
    "neon-logo-orbit-360-clean.gif",
    "neon-logo-orbit-transparent.webm",
  ];
  for (const name of shared) {
    const w = crypto.createHash("sha256").update(fs.readFileSync(path.join(webDir, name))).digest("hex");
    const m = crypto.createHash("sha256").update(fs.readFileSync(path.join(mobileDir, name))).digest("hex");
    assert.equal(m, w, `brand image hash drift: ${name}`);
  }

  // Mobile-only asset should remain present (app icon/stamp source).
  assert.ok(fs.existsSync(path.join(mobileDir, "neon-logo-orbit-still.png")));
});
