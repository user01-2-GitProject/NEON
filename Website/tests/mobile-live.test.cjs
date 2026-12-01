const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

test("mobile live room shows the current participant roster", () => {
  const screen = readFileSync("../MobileApp/app/live/[id].tsx", "utf8");
  assert.match(screen, /Participants \(\{participants\.length\}\)/);
  assert.match(screen, /participants\.map\(\(participant\) =>/);
  assert.match(screen, /participant\.display_name/);
  assert.match(screen, /participant\.role/);
});
