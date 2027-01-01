const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

// jimmy, Jan 1: "I should be able to override that stupid warning too."
const panel = readFileSync("components/EpisodesPanel.tsx", "utf8");
const first = readFileSync("components/FirstEpisode.tsx", "utf8");
const page = readFileSync("app/shows/[id]/page.tsx", "utf8");

test("a script that failed its fact check offers Make audio anyway on the first tap", () => {
  assert.match(panel, /useState\(held && !redo\)/);
  assert.match(panel, /const failedCheck = owner && .*=== "fail"/);
  assert.match(panel, /held=\{failedCheck\}/);
});

test("the page that follows a new episode offers it too, to the owner only", () => {
  assert.match(first, /mayOverride && latest\.current\?\.episodeId/);
  assert.match(first, /<MakeAudioButton episodeId=\{latest\.current\.episodeId\} held \/>/);
  assert.equal((page.match(/mayOverride=\{owner\}/g) ?? []).length, 2);
});

test("replacing audio still takes two taps", () => {
  assert.match(panel, /if \(redo && !armed\)/);
});
