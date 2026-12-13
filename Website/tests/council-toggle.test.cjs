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

test("news, money and current-events shows require the fact check crew", () => {
  const { councilRequired } = require("../lib/research.ts");
  assert.equal(councilRequired({ genres: ["news"] }), true);
  assert.equal(councilRequired({ genres: ["comedy", "money"] }), true);
  assert.equal(councilRequired({ style_guide: "## Format\nNews", genres: [] }), true);
  assert.equal(councilRequired({ style_guide: "## Format\nStory", genres: ["comedy"] }), false);
  assert.equal(councilRequired({ style_guide: null, genres: null }), false);
});

test("generation switches the crew on for a show that requires it before deciding to publish", () => {
  const gen = readFileSync("lib/generate.ts", "utf8");
  const heal = gen.indexOf("councilRequired(show)");
  assert.ok(heal > 0 && heal < gen.indexOf("const autoStatus"));
  assert.match(gen, /update shows set fact_check_council = true where id = \$\{showId\}/);
});
