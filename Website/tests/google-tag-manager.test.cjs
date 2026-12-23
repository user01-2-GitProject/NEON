const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const ID = "GTM-M9H282PS";
const layout = readFileSync("app/layout.tsx", "utf8");
const gtm = readFileSync("components/GoogleTagManager.tsx", "utf8");
const atlas = readFileSync("public/5w.html", "utf8");
const nextConfig = readFileSync("next.config.mjs", "utf8");

test("the root layout loads Google Tag Manager once, for every page", () => {
  assert.match(gtm, new RegExp(`GTM_ID = "${ID}"`));
  assert.match(gtm, /'gtm\.start'/);
  assert.match(gtm, /googletagmanager\.com\/gtm\.js\?id=/);
  assert.match(gtm, /googletagmanager\.com\/ns\.html\?id=/);
  assert.equal((layout.match(/<GoogleTagManagerScript \/>/g) || []).length, 1);
  assert.equal((layout.match(/<GoogleTagManagerNoScript \/>/g) || []).length, 1);
});

test("the standalone 5W Atlas page carries the same container", () => {
  assert.equal((atlas.match(new RegExp(`'${ID}'`, "g")) || []).length, 1);
  assert.match(atlas, new RegExp(`ns\\.html\\?id=${ID}`));
});

test("the CSP does not block Google Tag Manager", () => {
  const csp = nextConfig.match(/"Content-Security-Policy",\s*value:\s*"([^"]+)"/)[1];
  for (const d of ["script-src", "connect-src", "frame-src", "default-src", "img-src"]) {
    assert.ok(!csp.includes(d), `${d} would need googletagmanager.com allowed`);
  }
});
