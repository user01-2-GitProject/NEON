const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const { formatStamp } = require("../lib/format-date.ts");
const { parseShowNotes } = require("../lib/show-notes.ts");

const sources = (dir) => readdirSync(dir, { recursive: true })
  .filter((f) => f.endsWith(".tsx")).map((f) => join(dir, f));

test("episode times read the same on the server and in any browser", () => {
  const before = process.env.TZ;
  const seen = ["UTC", "Asia/Tokyo", "America/Los_Angeles"].map((tz) => {
    process.env.TZ = tz;
    return formatStamp("2026-12-04T10:01:00Z");
  });
  if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  assert.equal(new Set(seen).size, 1);
  assert.match(seen[0], /Dec 4, 2026.*5:01/);
  assert.doesNotMatch(readFileSync("components/EpisodesPanel.tsx", "utf8"), /toLocaleString\(\)/);
});

test("show notes render as headings, lists and paragraphs, not raw markdown", () => {
  assert.deepEqual(
    parseShowNotes("# Title\n\nFirst **bold** line\nsame paragraph\n\n## Key Takeaways\n\n- one [link](https://x.test)\n- two"),
    [
      { type: "p", text: "First bold line same paragraph" },
      { type: "h", text: "Key Takeaways" },
      { type: "ul", items: ["one link (https://x.test)", "two"] },
    ],
  );
  assert.deepEqual(parseShowNotes("Plain notes."), [{ type: "p", text: "Plain notes." }]);
});

test("light and dark are chosen in Settings only", () => {
  const offenders = [...sources("app"), ...sources("components")]
    .filter((f) => readFileSync(f, "utf8").includes("<ThemeToggle"));
  assert.deepEqual(offenders, []);
});
