const { test } = require("node:test");
const assert = require("node:assert/strict");

const clean = JSON.stringify({ notes: [] });
function fakeFetch(answers) {
  return async (_url, init) => {
    const body = JSON.parse(init.body);
    const content = answers[body.model];
    if (content === undefined) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) };
  };
}

test("correctionsFromFactCheck: worst first, plain notes, repeated lines explained, capped", async () => {
  const { correctionsFromFactCheck, parseCorrections, correctionsText, MAX_CORRECTIONS } = await import("../lib/corrections.ts");
  const list = correctionsFromFactCheck({ agent_notes: [
    { kind: "missing-context", message: "Leaves out the PPI report.", excerpt: "what's moving the markets", persona: "scholar" },
    { kind: "wrong", message: "Date check: December 20, 2026 is a Sunday, not a Saturday.", excerpt: "Saturday, December 20", persona: "quickdraw" },
    { kind: "wrong", message: "The S&P 500 is still hovering near all-time highs.", excerpt: "The S&P 500 is still hovering near all-time highs.", persona: "quickdraw" },
    { kind: "nonsense", message: "x", persona: "quickdraw" },
  ] });
  assert.deepEqual(list.map((c) => c.kind), ["wrong", "wrong", "missing-context"]);
  assert.equal(list[0].note, "December 20, 2026 is a Sunday, not a Saturday.");
  assert.equal(list[0].said, "Saturday, December 20");
  assert.match(list[1].note, /could not confirm/);
  assert.deepEqual(correctionsFromFactCheck(null), []);
  const many = correctionsFromFactCheck({ agent_notes: Array.from({ length: 20 }, (_, i) => ({ kind: "wrong", message: `m${i}`, excerpt: `e${i}`, persona: "quickdraw" })) });
  assert.equal(many.length, MAX_CORRECTIONS);
  assert.deepEqual(parseCorrections(JSON.stringify(list)), list);
  assert.equal(parseCorrections("not json"), null);
  assert.equal(parseCorrections("[]"), null);
  assert.equal(parseCorrections(JSON.stringify([{ kind: "evil", note: "x" }])), null);
  assert.match(correctionsText(list), /Correction: "Saturday, December 20" December 20, 2026 is a Sunday/);
  assert.equal(correctionsText(null), "");
});

test("a failed fact check publishes on its slot with the flags stored on the episode", async () => {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { toQuery } = await import("../lib/db.ts");
  const { runCrewForEpisode } = await import("../lib/council-runner.ts");
  const { parseCorrections } = await import("../lib/corrections.ts");
  const db = createSqliteClient(":memory:");
  const sql = (strings, ...values) => db.all(toQuery(strings, values));
  await sql`insert into users (id, email) values ('u1', 'news@example.test')`;
  await sql`insert into shows (id, user_id, title, timezone, fact_check_council)
    values ('s1', 'u1', 'Markets', 'America/New_York', 1)`;
  // e1's slot has passed; e2's is ahead (a Saturday in 2099); e3 was held for stale news.
  for (const [id, slot] of [["e1", "2026-12-05T17:00:00Z"], ["e2", "2099-12-05T17:00:00Z"], ["e3", "2026-12-12T17:00:00Z"]]) {
    await sql`insert into episodes (id, show_id, title, script, audio_url, scheduled_for)
      values (${id}, 's1', 'Ep', 'Happy Monday!', '/audio', ${slot})`;
    await sql`insert into runs (id, show_id, episode_id, started_at, briefing_snapshot, error)
      values (${`r-${id}`}, 's1', ${id}, '2026-12-05T13:00:00Z', 'Source', ${id === "e3" ? "Held as a draft: no current facts" : null})`;
  }
  const config = { apiKey: "k", independentLookup: false, fetchImpl: fakeFetch({ "openai/gpt-4o-mini": clean, "anthropic/claude-sonnet-4.5": clean }) };

  const past = await runCrewForEpisode(sql, "e1", "u1", config);
  assert.equal(past.fact_check.verdict, "fail");
  assert.equal(past.published, true);
  const [e1] = await sql`select status, published_at, corrections from episodes where id = 'e1'`;
  assert.equal(e1.status, "published");
  assert.ok(e1.published_at);
  const flags = parseCorrections(e1.corrections);
  assert.equal(flags.length, 1);
  assert.equal(flags[0].kind, "wrong");
  assert.match(flags[0].said, /Monday/);

  const ahead = await runCrewForEpisode(sql, "e2", "u1", config);
  assert.equal(ahead.fact_check.verdict, "fail");
  const [e2] = await sql`select status, published_at, corrections from episodes where id = 'e2'`;
  assert.equal(e2.status, "scheduled", "waits for its slot, then publish-due releases it");
  assert.equal(e2.published_at, null);
  assert.ok(parseCorrections(e2.corrections));

  const held = await runCrewForEpisode(sql, "e3", "u1", config);
  assert.equal(held.published, false);
  const [e3] = await sql`select status, corrections from episodes where id = 'e3'`;
  assert.equal(e3.status, "draft");
  assert.equal(e3.corrections, null);
});
