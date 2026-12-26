const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

// Jimmy, 2026-12-24: "we have it on the bottom bar that's good enough".
test("Ask NEON opens from the bottom bar and never sits on the All page", () => {
  assert.doesNotMatch(readFileSync("app/browse/page.tsx", "utf8"), /ask.?neon/i);
  assert.match(readFileSync("components/BottomNav.tsx", "utf8"), /label: "Ask N\.E\.O\.N\.",\s*href: "\/ask"/);
  const ask = readFileSync("app/ask/page.tsx", "utf8");
  assert.match(ask, /<AskNeon \/>/);
  assert.match(ask, /\/login\?next=\/ask/);
});
