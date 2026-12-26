const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const css = readFileSync("app/buttons.css", "utf8");

// Jimmy, 2026-12-25: thin lines, and the light is gold instead of white.
test("button edges stay thin, with a gold light", () => {
  assert.match(readFileSync("app/layout.tsx", "utf8"), /<body className="edged">/);
  const widths = [...css.matchAll(/border: (\d+)px solid transparent/g)].map((m) => m[1]);
  assert.ok(widths.length > 0 && widths.every((w) => w === "1"), widths.join());
  const lights = new Set([...css.matchAll(/--lit: (#[0-9A-F]{6})/g)].map((m) => m[1]));
  assert.deepEqual([...lights].sort(), ["#D9C79A", "#F6E2A4"]);
});
