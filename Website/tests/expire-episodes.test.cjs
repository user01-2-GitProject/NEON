const { test } = require("node:test");
const assert = require("node:assert/strict");

const DAILY = "## Format\nNews\n\nWhat time period?\nDaily";
const HISTORY = "## Format\nStorytelling\n\nWhat time period?\nHistory";

test("expireStaleEpisodes deletes only old episodes of 'about today' shows", async () => {
  const { expireStaleEpisodes } = await import("../lib/expire-episodes.ts");
  const calls = [];
  const db = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    if (text.includes("select e.id")) {
      return [{ id: "daily-old", style_guide: DAILY }, { id: "history-old", style_guide: HISTORY }];
    }
    return [];
  };
  const removed = [];
  const out = await expireStaleEpisodes(db, { delete: async (id) => removed.push(id) });

  assert.deepEqual(out, ["daily-old"]);
  assert.deepEqual(removed, ["daily-old"]);
  const select = calls[0];
  assert.match(select.text, /e\.keep = 0/);
  assert.match(select.text, /status = 'published'/);
  assert.ok(select.values.includes("-48 hours"));
  const del = calls.find((c) => c.text.startsWith("delete from episodes"));
  assert.deepEqual(del.values, ["daily-old"]);
  assert.match(del.text, /keep = 0/);
});
