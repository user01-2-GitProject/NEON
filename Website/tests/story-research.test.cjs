// History and true-crime shows tell one true story per episode. Their "Look up
// before each episode" section says how to choose it, so the subject is picked
// first and then its story is looked up. On Dec 26, 2026 only the first half
// happened: Rarely Make History read out a trend tracker's TikTok numbers.
const { test, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

process.env.STORAGE_PROVIDER = "r2";
process.env.OPENROUTER_API_KEY = "test-key";
process.env.LLM_PROVIDER = "openrouter";
process.env.OPENROUTER_MODEL = "some/model";
const env = {};
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env }) } });

let sql;
beforeEach(async () => {
  for (const key of Object.keys(env)) delete env[key];
  const { useDriver, sql: tag } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  sql = tag;
});

const ARGS = {
  showTitle: "Rarely Make History", showDescription: "One woman per episode.", today: "2026-12-26", timezone: "America/Detroit",
  brief: "Check if any notable historical women are trending on social media. We do a show about them.",
};
const TRENDS = "SUBJECT: Grace Fryer\n- A Radium Girls video had 13.6 million views [1]";

/** Answers the pick with `pick` and every story look-up with its own source. */
function searcher(pick = TRENDS) {
  const asked = [];
  const fetchImpl = async (_url, init) => {
    const [system, user] = JSON.parse(init.body).messages.map((m) => m.content);
    const picking = /only picks who or what/.test(system);
    asked.push({ picking, system, user });
    const n = asked.length;
    const url = picking ? "https://trends.example/tiktok" : `https://archive.example/${n}`;
    return Response.json({
      choices: [{ message: {
        content: picking ? pick : `- Story fact ${n} [1]`,
        annotations: [{ type: "url_citation", url_citation: { url, title: `Source ${n}` } }],
      } }],
      usage: { prompt_tokens: 10, completion_tokens: 1 },
    });
  };
  return { asked, fetchImpl };
}

test("the subject is picked first, then its story is looked up from beginning to end", async () => {
  const { lookUpStory } = await import("../lib/research.ts");
  const { asked, fetchImpl } = searcher();
  const r = await lookUpStory(ARGS, { minutes: 30, pastTitles: ["Sacagawea", "Hürrem Sultan"] }, fetchImpl);

  assert.equal(r.subject, "Grace Fryer");
  assert.deepEqual(asked.map((q) => q.picking), [true, false, false, false, false]);
  assert.match(asked[0].user, /trending on social media/, "the owner's own words choose the subject");
  assert.match(asked[0].system, /Never pick the subject of an earlier episode .*Sacagawea; Hürrem Sultan/);
  for (const q of asked.slice(1)) {
    assert.match(q.user, /The true story of Grace Fryer/);
    assert.doesNotMatch(q.user, /trending on social media/);
  }
  assert.equal(new Set(asked.map((q) => q.user)).size, 5, "each look-up asks for a different part");
  assert.equal(r.lookUps, 5);
  assert.equal(r.inputTokens, 50);
});

test("the writer gets the story and its sources, never the trend numbers", async () => {
  const { lookUpStory, researchBriefing, sourcesNote } = await import("../lib/research.ts");
  const { fetchImpl } = searcher();
  const r = await lookUpStory(ARGS, { minutes: 30, pastTitles: [] }, fetchImpl);
  const doc = researchBriefing(r, "2026-12-26").content_md;
  assert.match(doc, /THIS EPISODE IS ABOUT: Grace Fryer/);
  for (const n of [2, 3, 4, 5]) {
    assert.match(doc, new RegExp(`- Story fact ${n} \\[1\\]\\n\\nSources:\\n\\[1\\] Source ${n}: https://archive\\.example/${n}`), "each part keeps its own source numbers");
  }
  assert.equal(doc.match(/^Sources:$/gm).length, 4, "sources aren't listed twice");
  assert.doesNotMatch(doc + sourcesNote(r.sources), /million views|trends\.example/);
  assert.equal(r.sources.length, 4);
});

test("a planned episode already has its subject, and a short one needs fewer look-ups", async () => {
  const { lookUpStory, storyBriefs } = await import("../lib/research.ts");
  const { asked, fetchImpl } = searcher();
  const r = await lookUpStory({ ...ARGS, episodeTitle: "Mary Anning" }, { minutes: 5, pastTitles: [] }, fetchImpl);
  assert.equal(r.subject, "Mary Anning");
  assert.deepEqual(asked.map((q) => q.picking), [false]);
  assert.deepEqual([5, 12, 20, 30, 90].map((m) => storyBriefs("x", m).length), [1, 2, 3, 4, 5]);
  for (const m of [5, 20, 30]) {
    const all = storyBriefs("x", m).map((b) => b.brief).join("\n");
    for (const part of [/the world they came from/, /step by step/, /still matters/]) assert.match(all, part, `${m} minutes covers the whole story`);
  }
});

test("without a subject or a source nothing is written", async () => {
  const { lookUpStory } = await import("../lib/research.ts");
  await assert.rejects(lookUpStory(ARGS, { minutes: 30, pastTitles: [] }, searcher("- Nothing is trending").fetchImpl), /settle on who or what/);
  const warn = console.warn;
  console.warn = () => {};
  try {
    const fromMemory = async () => Response.json({ choices: [{ message: { content: "- From memory" } }] });
    await assert.rejects(lookUpStory({ ...ARGS, episodeTitle: "Grace Fryer" }, { minutes: 5, pastTitles: [] }, fromMemory), /any sources about Grace Fryer/);
  } finally { console.warn = warn; }
});

test("the subject line is read however the model dresses it", async () => {
  const { pickedSubject } = await import("../lib/research.ts");
  assert.equal(pickedSubject("SUBJECT: Grace Fryer\n- x"), "Grace Fryer");
  assert.equal(pickedSubject("**SUBJECT:** Khutulun, the wrestler princess.\n"), "Khutulun, the wrestler princess");
  assert.equal(pickedSubject("## Subject: \"Noor Inayat Khan\""), "Noor Inayat Khan");
  assert.equal(pickedSubject("SUBJECT: none"), null);
  assert.equal(pickedSubject("- The subject is hard to say"), null);
});

test("the review reads all of a long story's sources, so the last facts don't look made up", async () => {
  const { buildReputationPrompt } = await import("../lib/reputation-check.ts");
  const sources = `${"A fact. ".repeat(5_000)}THE LAST FACT`;
  assert.match(buildReputationPrompt("Script.", sources, "Show", "").user, /THE LAST FACT/);
});

const STYLE = [
  "## Format\nHistory", "## Setting\n- What time period? History",
  "## Look up before each episode\nCheck if any notable historical women are trending. We do a show about them.",
].join("\n\n");

test("a scheduled history episode is written from its subject's story", async () => {
  const mocked = [];
  const originalFetch = globalThis.fetch;
  const search = searcher();
  let writer;
  try {
    mocked.push(mock.module("../lib/claude.ts", { namedExports: {
      DEFAULT_OPENROUTER_MODEL: "some/model",
      mostImportant: () => null,
      estimateCostCents: () => 2,
      generateScript: async (args) => {
        writer = args;
        return { result: { title: "Grace Fryer", script: "Grace went to work at the dial factory. ".repeat(20).trim(), show_notes: "notes" }, model: "m", inputTokens: 1, outputTokens: 1 };
      },
    } }));
    globalThis.fetch = async (url, init) => {
      const { messages } = JSON.parse(init.body);
      if (/You are the researcher for a podcast/.test(messages[0].content)) return search.fetchImpl(url, init);
      return Response.json({ choices: [{ message: { content: '{"grade":"A","verdict":"pass","notes":[]}' } }] });
    };
    await sql`insert into shows (id, title, style_guide, genres, narration_mode, target_minutes)
      values ('rmh', 'Rarely Make History', ${STYLE}, '["history","global"]', 'external', 30)`;
    await sql`insert into episodes (id, show_id, title) values ('old', 'rmh', 'Sacagawea')`;
    const { generateEpisode } = await import("../lib/generate.ts");
    const { runId, episode } = await generateEpisode("rmh");

    const looked = writer.briefings.find((b) => b.filename.startsWith("looked-up-")).content_md;
    assert.match(looked, /THIS EPISODE IS ABOUT: Grace Fryer[\s\S]*Story fact 4/);
    assert.doesNotMatch(looked, /million views/);
    assert.match(search.asked[0].system, /Sacagawea/, "earlier episodes are left out of the pick");
    const [run] = await sql`select cost_cents, briefing_snapshot from runs where id = ${runId}`;
    assert.equal(run.cost_cents, 2 + 5 * 1, "every look-up is counted");
    assert.match(run.briefing_snapshot, /Story fact 4/, "the checkers see what the writer saw");
    assert.match(episode.show_notes, /\*\*Sources\*\*\n- Source \d: https:\/\/archive\.example/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const m of mocked) m.restore();
  }
});

test("history and true crime are made ahead even with a news-like second genre; news stays fresh", async () => {
  const { needsFreshEpisodes } = await import("../lib/show-kind.ts");
  const { shouldStartEpisode, quietHourFor } = await import("../lib/make-ahead.ts");
  const show = { id: "d2d90acd-7d69-4d19-83b8-3dfaa3236129", title: "Rarely Make History", genres: ["history", "global"], style_guide: STYLE, next_run_at: "2026-12-27T17:00:00.000Z" };
  assert.equal(needsFreshEpisodes(show), false);
  assert.equal(needsFreshEpisodes({ title: "Never Hurt a Fly", genres: ["true-crime", "news"], style_guide: "" }), false);
  assert.equal(needsFreshEpisodes({ title: "5W Global", genres: ["news", "global"], style_guide: "" }), true);
  assert.equal(needsFreshEpisodes({ title: "Today in Court", genres: ["true-crime", "news"], style_guide: "- What time period? Daily (today's news)" }), true);

  // Noon Sunday in New York: it starts the night before, not at 10 AM.
  assert.equal(quietHourFor(show.id), 23);
  assert.equal(shouldStartEpisode(show, new Date("2026-12-27T04:05:00Z")), true);
  // Missed that hour? Six hours before air still leaves room for cloned voices.
  assert.equal(shouldStartEpisode(show, new Date("2026-12-27T05:05:00Z")), false);
  assert.equal(shouldStartEpisode(show, new Date("2026-12-27T11:05:00Z")), true);
});

test("a voice container that drops out mid-episode costs one line, not the episode", async () => {
  const { cloneRenderStep, resumeRecordings } = await import("../lib/clone-render.ts");
  const sent = [];
  env.JOBS = { send: async (job, opts) => void sent.push({ job, opts }) };
  await sql`insert into shows (id, title) values ('s', 'Rarely Make History')`;
  // The two real failures, word for word (Dec 19 and Dec 20).
  for (const [i, reason] of ["Cloned voice failed (500): Container suddenly disconnected, try again", "Durable Object reset because its code was updated."].entries()) {
    const [run, ep] = [`run-${i}`, `ep-${i}`];
    await sql`insert into episodes (id, show_id, title, script) values (${ep}, 's', 'T', 'Words.')`;
    await sql`insert into runs (id, show_id, episode_id, status, tts_provider, attempt_count, scheduled_for)
      values (${run}, 's', ${ep}, 'running', 'queued', 1, ${new Date(Date.now() + (i + 1) * 3_600_000).toISOString()})`;
    const audio = mock.module("../lib/generate-episode-audio.ts", { namedExports: { generateEpisodeAudio: async () => { throw new Error(reason); } } });
    const { warn } = console;
    console.warn = () => {};
    try {
      sent.length = 0;
      assert.deepEqual(await cloneRenderStep(ep, run), { complete: false });
      assert.equal(sent[0].job.tries, 1);
      assert.equal(sent[0].opts.delaySeconds, 30, "the same line is tried again in half a minute");
      await cloneRenderStep(ep, run, undefined, { tries: 2 }).catch(() => {});
    } finally { console.warn = warn; audio.restore(); }
    assert.equal((await sql`select status from runs where id = ${run}`)[0].status, "failed");
    sent.length = 0;
    await resumeRecordings();
    assert.deepEqual(sent.map((s) => s.job.runId), [run], "still down: the hourly check carries on from the saved lines");
  }
});
