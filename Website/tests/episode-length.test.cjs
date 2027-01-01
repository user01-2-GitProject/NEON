// Episodes come out as long as their show is set for. On Dec 27, 2026 every
// show ran short, 5W USA at 4 of 20 minutes, for three reasons: the voices read
// faster than the pace the writer was given, a short script was never asked for
// again, and one look-up brought back facts for a few minutes however long the
// episode was.
const { test, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

process.env.STORAGE_PROVIDER = "r2";
process.env.OPENROUTER_API_KEY = "test-key";
process.env.LLM_PROVIDER = "openrouter";
process.env.OPENROUTER_MODEL = "some/model";
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env: {} }) } });

let sql;
beforeEach(async () => {
  const { useDriver, sql: tag } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  sql = tag;
});

const words = (n, w = "word") => Array.from({ length: n }, () => w).join(" ") + ".";
const count = (s) => s.trim().split(/\s+/).length;
const reply = (content, extra = {}) => Response.json({ choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content), ...extra } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
async function withFetch(fetchImpl, work) {
  const original = globalThis.fetch;
  const warn = console.warn;
  globalThis.fetch = fetchImpl;
  console.warn = () => {};
  try { return await work(); } finally { globalThis.fetch = original; console.warn = warn; }
}

// Real recordings, words and seconds, from the website's records (Dec 21 to 27).
const RECORDED = {
  "5W USA": [[884, 389], [404, 194], [438, 205], [314, 155], [563, 244]],
  "Booked and Cooked": [[1187, 404], [1124, 393], [1228, 423], [977, 342], [1176, 423]],
  "Never Hurt a Fly": [[2697, 1060], [2731, 1055], [3294, 1288]],
};

test("a show's pace comes from its own recordings, without the plugs", async () => {
  const { measuredPace } = await import("../lib/show-pace.ts");
  const { PLUG_SECONDS, WORDS_PER_MINUTE } = await import("../lib/script-length.ts");
  for (const [show, list] of Object.entries(RECORDED)) {
    const pace = measuredPace(list.map(([w, s]) => ({ script: words(w), duration_seconds: s })));
    for (const [w, s] of list) {
      const predicted = (w / pace) * 60 + PLUG_SECONDS;
      assert.ok(Math.abs(predicted - s) / s < 0.12, `${show}: ${w} words read in ${s}s, predicted ${Math.round(predicted)}s`);
    }
  }
  assert.equal(measuredPace([]), WORDS_PER_MINUTE);
  // A length that can't belong to the script, or a clip that is mostly plug, says nothing.
  assert.equal(measuredPace([{ script: words(3000), duration_seconds: 200 }, { script: words(40), duration_seconds: 70 }, { script: null, duration_seconds: null }]), WORDS_PER_MINUTE);
});

test("only measured recordings of this show count, the latest first", async () => {
  const { showPace } = await import("../lib/show-pace.ts");
  await sql`insert into shows (id, title) values ('s', 'S'), ('other', 'O')`;
  const add = (id, show, at, url, w, sec) => sql`insert into episodes (id, show_id, title, script, audio_url, duration_seconds, created_at) values (${id}, ${show}, 'E', ${words(w)}, ${url}, ${sec}, ${at})`;
  await add("a", "s", "2026-12-20T00:00:00Z", "/a", 1000, 350); // 200 a minute
  await add("b", "s", "2026-12-21T00:00:00Z", null, 1000, 600); // never recorded
  await add("c", "s", "2026-12-11T00:00:00Z", "/c", 1000, 650); // an estimate
  await add("d", "other", "2026-12-20T00:00:00Z", "/d", 1000, 650);
  assert.equal(await showPace(sql, "s"), 200);
  assert.equal(await showPace(async () => { throw new Error("database asleep"); }, "s"), 165, "a database problem never stops an episode");
});

const ARGS = { showTitle: "S", showDescription: "d", targetMinutes: 10, wordsPerMinute: 120, briefings: [{ filename: "b.md", content_md: "Facts." }] }; // 1,100 words

test("a script that comes back short is asked for again, with what it left out", async () => {
  const { generateScript } = await import("../lib/claude.ts");
  const asked = [];
  const run = (answers, args = {}) => withFetch(async (_url, init) => {
    asked.push(JSON.parse(init.body).messages[1].content);
    return reply(answers[asked.length - 1]);
  }, () => { asked.length = 0; return generateScript({ ...ARGS, ...args }); });
  const first = { title: "T", script: words(400), show_notes: "n" };

  let out = await run([first, { script: words(800) }, { script: words(1050) }], { lookedUp: true });
  assert.equal(count(out.result.script), 1050);
  assert.deepEqual([out.result.title, out.result.show_notes, out.inputTokens], ["T", "n", 30]);
  assert.match(asked[1], /is 400 words long and should be about 1100/);
  assert.match(asked[1], /Every added sentence needs its fact in the source material/);
  assert.match(asked[1], /BRIEFING: b\.md/, "the writer has the sources in front of it");

  // Nothing true left to add, a shorter answer or a broken one: keep what there is.
  for (const answer of [{ script: "UNCHANGED" }, { script: words(100) }, "sorry"]) {
    out = await run([first, answer]);
    assert.equal(count(out.result.script), 400);
    assert.equal(asked.length, 2);
  }
  out = await run([{ ...first, script: words(1000) }]);
  assert.equal(asked.length, 1, "close enough is left alone");

  // A model this slow gets no second ask: the episode has a slot to make.
  const now = Date.now;
  let clock = now();
  Date.now = () => (clock += 5 * 60_000);
  try { await run([first]); } finally { Date.now = now; }
  assert.equal(asked.length, 1);
});

test("a script that stays too long loses whole lines, and nothing gets reworded", async () => {
  const { generateScript } = await import("../lib/claude.ts");
  const { withoutLines } = await import("../lib/long-script.ts");
  // 100 words a line: 1,800 where 1,100 were asked.
  const lines = Array.from({ length: 18 }, (_, i) => `${i % 2 ? "Ben" : "Ana"}: ${words(99, `line${i + 1}`)}`);
  const script = lines.join("\n");
  const without = (...n) => lines.filter((_, i) => !n.includes(i + 1)).join("\n");
  const asked = [];
  const run = (cuts) => withFetch(async (_url, init) => {
    const { content } = JSON.parse(init.body).messages[1];
    asked.push(content);
    return reply(/lines numbered/.test(content) ? cuts : { title: "T", show_notes: "n", script });
  }, () => { asked.length = 0; return generateScript(ARGS); });

  let out = await run({ cuts: [[5, 7], [10, 12], [14, 15]] });
  assert.equal(asked.length, 3, "written, asked to be shorter, then cut");
  assert.match(asked[2], /is 1800 words long and must be about 1100[\s\S]*\n18\. Ben: line18/);
  assert.equal(out.result.script, without(5, 6, 7, 10, 11, 12), "it stops once it fits");
  assert.deepEqual([out.result.title, out.inputTokens], ["T", 30]);

  // The opening, the ending and anything that makes it too short stay in.
  assert.equal(withoutLines(script, 1100, [[1, 4], [16, 18], [3, 16], ["x", 5], [9, 8], [6, 7]]), without(6, 7));
  // An answer that says nothing keeps the script.
  for (const cuts of [{}, "sorry"]) assert.equal((await run(cuts)).result.script, script);
  // One host in long paragraphs is cut by the sentence.
  const solo = Array.from({ length: 20 }, (_, i) => words(10, `s${i + 1}`)).join(" ");
  assert.equal(withoutLines(solo, 160, [[4, 6]]), solo.replace(/s4[\s\S]*?(?=s7)/, ""));
});

test("each part of a long episode is brought to its length", async () => {
  const { generateScript } = await import("../lib/claude.ts");
  const out = await withFetch(async (_url, init) => {
    const [{ content: system }, { content: user }] = JSON.parse(init.body).messages;
    const part = /writing part (\d) of/.exec(system)?.[1];
    if (!part) return reply({ title: "T", show_notes: "n", parts: ["a", "b", "c"] });
    if (/Your last try at this part/.test(user)) return reply({ script: words(1200, `more${part}`) });
    return reply({ script: words(part === "2" ? 1200 : 500, `p${part}`) });
  }, () => generateScript({ ...ARGS, targetMinutes: 30 }));
  assert.deepEqual(out.result.script.split("\n").map((p) => `${p.split(" ")[0]} ${count(p)}`), ["more1 1200", "p2 1200", "more3 1200"]);
});

const NEWS = { showTitle: "5W", showDescription: "News", brief: "Today's news.\nSites: apnews.com", today: "2026-12-27", timezone: "America/Detroit" };
const cite = (n) => ({ annotations: [{ type: "url_citation", url_citation: { url: `https://apnews.com/${n}`, title: `Source ${n}` } }] });
/** Lists `stories` when planning; answers every other look-up, or fails the ones `fail` picks. */
function searcher(stories, fail = () => false) {
  const asked = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    const [system, user] = body.messages.map((m) => m.content);
    const planning = /This look-up plans the episode/.test(system);
    if (fail(user)) return new Response("busy", { status: 503 });
    asked.push({ planning, system, user, tools: body.tools });
    const n = asked.length;
    return reply(planning ? stories.map((s) => `STORY: ${s}\n- Short fact about ${s} [1]`).join("\n") : `- Deep fact ${n} [1]`, cite(n));
  };
  return { asked, fetchImpl };
}
const TWELVE = Array.from({ length: 12 }, (_, i) => `Story ${String.fromCharCode(65 + i)}`);

test("a 20-minute news episode goes into its stories; a short one still takes one look-up", async () => {
  const { lookUpTopics, researchBriefing } = await import("../lib/research.ts");
  const s = searcher(TWELVE);
  const r = await lookUpTopics(NEWS, { minutes: 20 }, s.fetchImpl);
  assert.match(s.asked[0].system, /List the 12 separate stories/);
  assert.deepEqual(s.asked.map((a) => a.planning), [true, false, false, false, false]);
  for (const story of TWELVE) assert.equal(s.asked.slice(1).filter((a) => a.user.includes(`${story}\n`)).length, 1, `${story} is looked up once`);
  assert.match(s.asked[1].user, /Story A\n2\. Story E\n3\. Story I/, "the big stories are spread out");
  assert.match(s.asked[1].user, /who, what, when, where, why and how/);
  assert.deepEqual(s.asked[1].tools[0].parameters.allowed_domains, ["apnews.com"], "the owner's sites still count");
  assert.equal(r.lookUps, 5);
  const doc = researchBriefing(r, "2026-12-27").content_md;
  assert.equal(doc.match(/^Sources:$/gm).length, 4, "each look-up keeps its own source numbers");
  assert.doesNotMatch(doc, /Short fact/);

  const short = searcher(TWELVE);
  const one = await lookUpTopics(NEWS, { minutes: 5 }, short.fetchImpl);
  assert.deepEqual([one.lookUps, short.asked.length, short.asked[0].planning], [1, 1, false]);
  assert.equal(researchBriefing(one, "2026-12-27").content_md.match(/^Sources:$/gm).length, 1);
});

test("a failed look-up leaves the episode with the plan's facts instead of stopping it", async () => {
  await withFetch(globalThis.fetch, async () => {
    const error = console.error;
    console.error = () => {};
    try {
      const { lookUpTopics } = await import("../lib/research.ts");
      let r = await lookUpTopics(NEWS, { minutes: 20 }, searcher(TWELVE, (u) => /1\. Story B/.test(u)).fetchImpl);
      assert.match(r.notes, /Deep fact/);
      assert.match(r.notes, /## In short\n[\s\S]*Short fact about Story B/);
      assert.equal(r.lookUps, 4);
      r = await lookUpTopics(NEWS, { minutes: 20 }, searcher(TWELVE, (u) => /in depth/.test(u)).fetchImpl);
      assert.match(r.notes, /Short fact about Story L/);
      assert.equal(r.lookUps, 1);
      // No stories to be found in the plan: it is one ordinary look-up.
      r = await lookUpTopics(NEWS, { minutes: 20 }, async () => reply("- Fact [1]", cite(1)));
      assert.deepEqual([r.lookUps, r.inParts, r.notes], [1, false, "- Fact [1]"]);
    } finally { console.error = error; }
  });
});

test("stories are read however the model dresses them", async () => {
  const { pickedStories } = await import("../lib/research.ts");
  assert.deepEqual(pickedStories("**STORY:** One thing.\n- x\n### STORY 2: Two\n3. STORY: Three\n- STORY: Two\nThe story: no"), ["One thing.", "Two", "Three"]);
});

test("a long history or true-crime show is looked up even when its owner didn't ask", async () => {
  const { pastShowBrief } = await import("../lib/research.ts");
  const show = { style_guide: "An NFL Films-style documentary show about legendary football stories.", description: "", target_minutes: 45 };
  const docs = [{ content_md: "youtube channels: nfl films, rich eisen show" }];
  const brief = pastShowBrief(show, docs);
  assert.match(brief, /legendary football stories/);
  assert.match(brief, /Where the owner says to look: youtube channels: nfl films/);
  assert.equal(pastShowBrief({ ...show, target_minutes: 10 }, docs), null, "a short one is written as before");
  assert.equal(pastShowBrief(show, [{ content_md: "x".repeat(3000) }]), null, "the owner's own material is the source");
  assert.equal(pastShowBrief({ ...show, style_guide: "- One story or several per episode? Several stories" }, docs), null);
});

// Mocked once, after the tests that need the real writer: generate.ts keeps the
// module it first loaded.
let writer;
let mocked;
async function generate({ genres, minutes, style, owner = true, fetchImpl }) {
  process.env.OWNER_EMAILS = "a@example.test";
  mocked ??= mock.module("../lib/claude.ts", { namedExports: {
    DEFAULT_OPENROUTER_MODEL: "some/model", mostImportant: () => null, estimateCostCents: () => 2,
    generateScript: async (args) => { writer = args; return { result: { title: "T", script: words(100), show_notes: "n" }, model: "m", inputTokens: 1, outputTokens: 1 }; },
  } });
  await sql`insert into users (id, email, role, owner_approved) values ('u', 'a@example.test', ${owner ? "owner" : "member"}, ${owner ? 1 : 0})`;
  await sql`insert into shows (id, user_id, title, style_guide, genres, narration_mode, target_minutes, fact_check_council) values ('s', 'u', 'S', ${style}, ${JSON.stringify(genres)}, 'external', ${minutes}, 0)`;
  await sql`insert into episodes (id, show_id, title, script, audio_url, duration_seconds, created_at) values ('old', 's', 'Old', ${words(1000)}, '/a', 350, '2026-12-20T00:00:00Z')`;
  const asked = [];
  await withFetch(async (url, init) => {
    const system = JSON.parse(init.body).messages[0].content;
    if (/You are the researcher for a podcast/.test(system)) { asked.push(system); return fetchImpl(url, init); }
    return reply({ grade: "A", verdict: "pass", notes: [] });
  }, async () => {
    const { generateEpisode } = await import("../lib/generate.ts");
    await generateEpisode("s");
  });
  const [run] = await sql`select cost_cents from runs`;
  return { writer, asked, run };
}

test("an owner's news show gets its look-ups and its own pace", async () => {
  const { writer, asked, run } = await generate({ genres: ["entertainment"], minutes: 20, style: "## Look up before each episode\nToday's news.", fetchImpl: searcher(TWELVE).fetchImpl });
  assert.equal(writer.wordsPerMinute, 200);
  assert.equal(asked.length, 5);
  assert.equal(run.cost_cents, 2 + 5 * 3, "every look-up is counted");
  assert.match(writer.briefings.at(-1).content_md, /Deep fact/);
});

test("a member's show keeps to one look-up, which is what its plan pays for", async () => {
  const { writer, asked } = await generate({ genres: ["entertainment"], minutes: 20, owner: false, style: "## Look up before each episode\nToday's news.", fetchImpl: searcher(TWELVE).fetchImpl });
  assert.equal(asked.length, 1);
  assert.equal(writer.wordsPerMinute, 200, "but it does get the right pace");
});

test("a long story show without a look-up section is told from sources; if they can't be found it is written as before", async () => {
  const story = async (_url, init) => reply(/only picks who or what/.test(JSON.parse(init.body).messages[0].content) ? "SUBJECT: The Ice Bowl" : "- Story fact [1]", cite(1));
  const made = await generate({ genres: ["sports", "history"], minutes: 45, style: "Documentary football stories.", fetchImpl: story });
  assert.equal(made.asked.length, 6, "the pick and five look-ups");
  assert.equal(made.writer.lookedUp, true);
  assert.match(made.writer.briefings.at(-1).content_md, /THIS EPISODE IS ABOUT: The Ice Bowl/);
});

test("a look-up nobody asked for never stops a story show", async () => {
  const error = console.error;
  console.error = () => {};
  try {
    const { writer } = await generate({ genres: ["history"], minutes: 45, style: "Documentary stories.", fetchImpl: async () => new Response("busy", { status: 503 }) });
    assert.equal(writer.lookedUp, false);
  } finally { console.error = error; }
});
