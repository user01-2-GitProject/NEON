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
    if (text.startsWith("delete from episodes")) return [{ id: values[0] }];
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
  assert.deepEqual(del.values, ["daily-old", 5]);
  assert.match(del.text, /keep = 0/);
  assert.match(select.text, /kept\.show_id = e\.show_id/);
  assert.match(del.text, /kept\.show_id = episodes\.show_id/);
  assert.ok(select.values.includes(5));
  assert.ok(del.values.includes(5));
});

test("expireStaleEpisodes pages past evergreen episodes and deletes the row before the audio", async () => {
  const { expireStaleEpisodes } = await import("../lib/expire-episodes.ts");
  const order = [];
  let selects = 0;
  const db = async (strings, ...values) => {
    const text = strings.join("?");
    if (text.includes("select e.id")) {
      selects++;
      if (selects === 1) return Array.from({ length: 200 }, (_, i) => ({ id: `h${i}`, style_guide: HISTORY }));
      assert.equal(values.at(-1), 200, "second page skips the 200 evergreen rows");
      return [{ id: "daily-late", style_guide: DAILY }];
    }
    if (text.startsWith("delete from episodes")) {
      order.push(`row:${values[0]}`);
      return [{ id: values[0] }];
    }
    return [];
  };
  const out = await expireStaleEpisodes(db, { delete: async (id) => order.push(`audio:${id}`) });
  assert.deepEqual(out, ["daily-late"]);
  assert.deepEqual(order, ["row:daily-late", "audio:daily-late"]);
});

test("a show keeps its 5 newest published episodes with audio, and Keep forever still holds", async () => {
  const { expireStaleEpisodes, KEEP_NEWEST_EPISODES } = await import("../lib/expire-episodes.ts");
  const { FEED_EPISODE_CAP } = await import("../lib/feed-cap.ts");
  const { sql, useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  assert.equal(KEEP_NEWEST_EPISODES, 5);
  assert.equal(KEEP_NEWEST_EPISODES, FEED_EPISODE_CAP);
  useDriver(createSqliteClient(":memory:"));
  const hoursAgo = (hours) => new Date(Date.now() - hours * 3600e3).toISOString();
  await sql`insert into shows (id, title, style_guide) values
    ('weekly', 'Sports Card Trends', ${DAILY}),
    ('daily', '5W USA', ${DAILY})`;
  const add = (id, show, at, keep = 0, audio = true) => sql`
    insert into episodes (id, show_id, title, status, published_at, audio_url, byte_size, keep)
    values (${id}, ${show}, ${id}, 'published', ${at}, ${audio ? `/api/episodes/${id}/audio` : null}, ${audio ? 1000 : 0}, ${keep})`;
  await add("only", "weekly", hoursAgo(72));
  await add("pinned", "weekly", hoursAgo(200), 1);
  // Six old playable episodes plus one from the last 48 hours.
  for (let i = 1; i <= 6; i++) await add(`d${i}`, "daily", hoursAgo(50 + i));
  await add("fresh", "daily", hoursAgo(12));
  await add("silent", "daily", hoursAgo(80), 0, false);
  const removed = [];
  const out = await expireStaleEpisodes(sql, { delete: async (id) => removed.push(id) });
  // fresh plus d1-d4 are the 5 newest with audio. d5, d6 and the silent row are older than 48 hours.
  assert.deepEqual(out.sort(), ["d5", "d6", "silent"]);
  assert.deepEqual(removed.sort(), ["d5", "d6", "silent"]);
  const left = (await sql`select id from episodes order by id`).map((row) => row.id);
  assert.deepEqual(left, ["d1", "d2", "d3", "d4", "fresh", "only", "pinned"]);
});
