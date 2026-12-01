const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const route = readFileSync("app/api/shows/[id]/route.ts", "utf8");
const panel = readFileSync("components/EpisodesPanel.tsx", "utf8");

test("show PATCH stores fact_check_council only for a literal true", () => {
  assert.match(route, /body\.fact_check_council !== undefined/);
  assert.match(route, /fact_check_council = \$\{body\.fact_check_council === true\}/);
});

test("episodes panel offers the council toggle", () => {
  assert.match(panel, /CouncilToggle/);
  assert.match(panel, /fact_check_council/);
});
