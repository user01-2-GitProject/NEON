const { test } = require("node:test");
const assert = require("node:assert/strict");

test("public feed slugs come from the stored slug, or from the title", async () => {
  const { slugFromTitle, showFeedSlug, publicFeedPath, showForFeedSlug } = require("../lib/show-slug.ts");
  assert.equal(slugFromTitle("Beating the S&P"), "beating-the-s-p");
  assert.equal(slugFromTitle("AI - A OK with Al Ellem, LLM"), "ai-a-ok-with-al-ellem-llm");
  assert.equal(showFeedSlug({ slug: "5w-global", title: "5W Global" }), "5w-global");
  assert.equal(showFeedSlug({ slug: null, title: "Beating the S&P" }), "beating-the-s-p");
  assert.equal(publicFeedPath({ title: "Beating the S&P", rss_token: "tok", is_active: true }), "/beating-the-s-p/feed.xml");
  assert.equal(publicFeedPath({ title: "Hidden", rss_token: "tok", is_active: false }), "/feed/tok");

  const { sql, useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into shows (id, title, rss_token, is_active, slug) values
    ('s1', 'Beating the S&P', 'tok-sp', 1, null),
    ('s2', 'Gone', 'tok-gone', 0, 'gone')`;
  assert.deepEqual(await showForFeedSlug(sql, "beating-the-s-p"), { id: "s1", rss_token: "tok-sp", slug: "beating-the-s-p" });
  assert.equal(await showForFeedSlug(sql, "gone"), null);
  assert.equal(await showForFeedSlug(sql, "nope"), null);
});
