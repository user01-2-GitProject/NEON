const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");

test("all routed desks have distinct editorial copy and a print treatment", async () => {
  const { GENRES } = await import("../lib/genres.ts");
  const { GENRE_EDITORIAL } = await import("../lib/genre-editorial.ts");
  const styles = readFileSync("app/[show]/genre.css", "utf8");
  assert.deepEqual(Object.keys(GENRE_EDITORIAL).sort(), GENRES.map(({ slug }) => slug).sort());
  assert.equal(new Set(Object.values(GENRE_EDITORIAL).map(({ marker }) => marker)).size, GENRES.length);
  for (const { slug } of GENRES) assert.ok(styles.includes(`[data-desk="${slug}"]`), slug);
});

test("genre editions surface only latest public active releases and don't repeat the lead", async () => {
  const { findGenre } = await import("../lib/genres.ts");
  const { getGenreEdition } = await import("../lib/genre-editions.ts");
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync("db/d1/0001_init.sql", "utf8"));
    db.exec(`
      insert into shows (id, title, is_active, is_public) values
        ('global', '5W Global News', 1, 1), ('usa', '5W USA News', 1, 1),
        ('sports', 'District Daily Dose', 1, 1), ('private', '5W News USA', 1, 0),
        ('inactive', '5W News Global', 0, 1);
      insert into episodes (id, show_id, title, audio_url, status, published_at) values
        ('global-draft', 'global', 'Draft', '/draft', 'draft', '2026-12-07'),
        ('usa-latest', 'usa', 'Text only', null, 'published', '2026-12-06'),
        ('global-latest', 'global', 'Latest', '/latest', 'published', '2026-12-05'),
        ('global-old', 'global', 'Older', '/old', 'published', '2026-12-04'),
        ('sports-latest', 'sports', 'Sports', '/sports', 'published', '2026-12-03'),
        ('private-episode', 'private', 'Private', '/private', 'published', '2026-12-07'),
        ('inactive-episode', 'inactive', 'Inactive', '/inactive', 'published', '2026-12-07');
    `);
    const sql = async (strings, ...values) => db.prepare(strings.join("?")).all(...values);
    const news = await getGenreEdition(sql, findGenre("news"));
    assert.equal(news.lead.id, "global-latest");
    assert.deepEqual(news.episodes.map(({ id }) => id), ["usa-latest"]);
    assert.deepEqual(news.network.map(({ id }) => id), ["sports-latest"]);

    const global = await getGenreEdition(sql, findGenre("global"));
    assert.equal(global.lead.id, "global-latest");
    assert.deepEqual(global.episodes, []);
    assert.deepEqual(global.network, []);

    const tech = await getGenreEdition(() => assert.fail("Unassigned desks need no query"), findGenre("tech"));
    assert.deepEqual(tech, { lead: null, episodes: [], network: [] });
  } finally {
    db.close();
  }
});
