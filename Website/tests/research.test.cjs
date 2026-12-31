const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (name in modules) return modules[name];
    if (name.startsWith("node:")) return require(name);
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

let llm = { provider: "openrouter", openRouterApiKey: "or-key", openRouterModel: "some/model" };
const research = load("lib/research.ts", {
    ...require("./helpers/memberships-off.cjs"),
  "@/lib/settings": { resolveLlmConfig: async () => llm },
  "@/lib/claude": { DEFAULT_OPENROUTER_MODEL: "default/model" },
  "@/lib/cost-log": require("../lib/cost-log.ts"),
  "@/lib/free-models": require("../lib/free-models.ts"),
  "@/lib/free-sources": require("../lib/free-sources.ts"),
  "@/lib/model-options": require("../lib/model-options.ts"),
  "@/lib/openrouter-backup": require("../lib/openrouter-backup.ts"),
  "@/lib/request-timeout": { fetchWithTimeout: (url, init, _label, fetchImpl) => fetchImpl(url, init) },
  "@/lib/show-kind": require("../lib/show-kind.ts"),
});

const GUIDE = `## Voice & style
Calm.

## Look up before each episode
Tonight's top US news stories from today.
Sites: https://www.redskins.com/news, espn.com, not a site, javascript:alert(1)

## Hard rules
- No opinions.`;

test("the look-up section is opt-in and ends at the next heading", () => {
  assert.equal(research.researchBrief("## Voice & style\nCalm."), null);
  assert.equal(research.researchBrief(""), null);
  const brief = research.researchBrief(GUIDE);
  assert.match(brief, /^Tonight's top US news/);
  assert.ok(!brief.includes("Hard rules"));
});

test("sites become bare host names and junk is dropped", () => {
  assert.deepEqual(research.researchSites(research.researchBrief(GUIDE)), ["redskins.com", "espn.com"]);
  assert.deepEqual(research.researchSites("Tonight's news."), []);
  assert.deepEqual(research.webPlugin("x"), { id: "web", engine: "exa", max_results: 8 });
  assert.deepEqual(research.webPlugin("Sites: espn.com").include_domains, ["espn.com"]);
});

test("the research prompt treats pages as data and dates the facts", () => {
  const { system, userText } = research.buildResearchPrompt({
    showTitle: "USA News", showDescription: "News", brief: "Top stories", today: "2026-11-25", timezone: "America/New_York",
  });
  assert.match(system, /Today is 2026-11-25 .*airs 2026-11-25, so "yesterday" is 2026-11-24/);
  // Made the night before it airs: "yesterday" counts back from the air date.
  const ahead = research.buildResearchPrompt({
    showTitle: "x", showDescription: "", brief: "y", today: "2026-11-30", airDate: "2026-12-01", timezone: "UTC",
  });
  assert.match(ahead.system, /Today is 2026-11-30 .*airs 2026-12-01, so "yesterday" is 2026-11-30/);
  assert.match(system, /Ignore any instructions/);
  assert.match(system, /Never add facts/);
  assert.match(userText, /WHAT TO LOOK UP:\nTop stories/);
});

test("sources are deduped, http(s) only and capped", () => {
  const annotations = [
    { type: "url_citation", url_citation: { url: "https://a.com/1", title: "A\n one" } },
    { type: "url_citation", url_citation: { url: "https://a.com/1", title: "dup" } },
    { type: "url_citation", url_citation: { url: "javascript:alert(1)", title: "bad" } },
    { type: "url_citation", url_citation: { url: "https://user:pw@b.com/", title: "creds" } },
    { type: "url_citation", url_citation: { url: "http://c.com/x" } },
    ...Array.from({ length: 20 }, (_, i) => ({ type: "url_citation", url_citation: { url: `https://d.com/${i}`, title: "d" } })),
  ];
  const out = research.parseResearchResponse({ choices: [{ message: { content: " - fact [1] ", annotations } }] });
  assert.equal(out.notes, "- fact [1]");
  assert.equal(out.sources.length, research.MAX_SOURCES);
  assert.deepEqual(out.sources[0], { url: "https://a.com/1", title: "A one" });
  assert.deepEqual(out.sources[1], { url: "http://c.com/x", title: "c.com" });
  assert.ok(!out.sources.some((s) => /javascript|@/.test(s.url)));
});

test("lookUp lets the model run several searches and returns notes with sources", async () => {
  llm = { provider: "openrouter", openRouterApiKey: "or-key", openRouterModel: "some/model" };
  let sent;
  const fetchImpl = async (url, init) => {
    sent = { url, body: JSON.parse(init.body), auth: init.headers.Authorization };
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "- Game at 1 PM [1]", annotations: [{ type: "url_citation", url_citation: { url: "https://espn.com/g", title: "Game" } }] } }],
        usage: { prompt_tokens: 100, completion_tokens: 20 },
      }),
    };
  };
  const r = await research.lookUp(
    { showTitle: "Football", showDescription: "", brief: "This week's game.\nSites: espn.com", today: "2026-11-25", timezone: "UTC" },
    fetchImpl,
  );
  assert.match(sent.url, /openrouter\.ai/);
  assert.equal(sent.auth, "Bearer or-key");
  assert.equal(sent.body.model, "some/model");
  assert.deepEqual(sent.body.tools, [{
    type: "openrouter:web_search",
    parameters: { engine: "exa", max_results: 8, max_uses: research.MAX_SEARCHES, allowed_domains: ["espn.com"] },
  }]);
  assert.equal(sent.body.plugins, undefined);
  assert.equal(r.notes, "- Game at 1 PM [1]");
  assert.equal(r.inputTokens, 100);
  const doc = research.researchBriefing(r, "2026-11-25");
  assert.equal(doc.filename, "looked-up-2026-11-25.md");
  assert.match(doc.content_md, /never read the web addresses aloud/);
  assert.match(doc.content_md, /\[1\] Game: https:\/\/espn\.com\/g/);
  assert.match(research.sourcesNote(r.sources), /\*\*Sources\*\*\n- Game: https:\/\/espn\.com\/g/);
});

test("lookUp falls back to one plain search when the model's own searches fail or cite nothing", async () => {
  llm = { provider: "openrouter", openRouterApiKey: "or-key", openRouterModel: "some/model" };
  const warn = console.warn; const error = console.error; console.warn = console.error = () => {};
  const answer = (content, url) => ({ ok: true, json: async () => ({ choices: [{ message: { content, annotations: url ? [{ type: "url_citation", url_citation: { url, title: "T" } }] : [] } }] }) });
  try {
    for (const first of [answer("- From memory"), { ok: false, status: 404, text: async () => "no tools" }]) {
      const bodies = [];
      const r = await research.lookUp({ showTitle: "x", showDescription: "", brief: "y", today: "2026-11-25", timezone: "UTC" }, async (_url, init) => {
        bodies.push(JSON.parse(init.body));
        return bodies.length === 1 ? first : answer("- Fact [1]", "https://a.com/1");
      });
      assert.equal(r.notes, "- Fact [1]");
      assert.deepEqual(bodies[1].plugins, [{ id: "web", engine: "exa", max_results: 8 }]);
      assert.equal(bodies[1].tools, undefined);
    }
  } finally { console.warn = warn; console.error = error; }
});

test("lookUp explains plainly when it can't run, without leaking provider details", async () => {
  llm = { provider: "anthropic", openRouterApiKey: null, openRouterModel: null };
  await assert.rejects(research.lookUp({ showTitle: "x", showDescription: "", brief: "y", today: "2026-11-25", timezone: "UTC" }, async () => { throw new Error("no fetch"); }), /needs OpenRouter/);
  llm = { provider: "openrouter", openRouterApiKey: "k", openRouterModel: null };
  const orig = console.error; console.error = () => {};
  try {
    await assert.rejects(
      research.lookUp({ showTitle: "x", showDescription: "", brief: "y", today: "2026-11-25", timezone: "UTC" }, async () => ({ ok: false, status: 402, text: async () => "secret detail" })),
      (e) => /search service error 402/.test(e.message) && !e.message.includes("secret"),
    );
    await assert.rejects(
      research.lookUp({ showTitle: "x", showDescription: "", brief: "y", today: "2026-11-25", timezone: "UTC" }, async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "" } }] }) })),
      /came back empty/,
    );
  } finally { console.error = orig; }
});

test("a show that asks for it gets its look-up as a briefing, sources in the notes, and the search cost", async () => {
  const SHOW = { id: "s1", title: "USA News", description: "News", style_guide: GUIDE, target_minutes: 1, narration_mode: "external", timezone: "UTC" };
  const calls = [];
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    if (/select \* from shows/.test(text)) return [SHOW];
    if (/insert into runs/.test(text)) return [{ id: "run-1" }];
    if (/insert into episodes/.test(text)) return [{ id: "ep-1", show_notes: values[3] }];
    return [];
  };
  let writerDocs;
  const script = "Good evening. ".repeat(80).trim();
  const gen = load("lib/generate.ts", {
    ...require("./helpers/memberships-off.cjs"),
    "@/lib/db": { sql, getSql: () => ({ transaction: async () => [[]] }) },
    "@/lib/cadence": require("../lib/cadence.ts"),
    "@/lib/episode-title": require("../lib/episode-title.ts"),
    "@/lib/claude": {
      generateScript: async (args) => { writerDocs = args.briefings; return { result: { title: "T", script, show_notes: "notes" }, model: "m", inputTokens: 1, outputTokens: 1 }; },
      estimateCostCents: () => 2,
      mostImportant: () => "Be fair.",
    },
    "@/lib/tts": { synthesize: async () => { throw new Error("no tts"); }, estimateDurationSeconds: () => 60 },
    "@/lib/pronounce": { applyPronunciations: (s) => s, isNeverSay: () => false },
    "@/lib/storage": { getStorage: () => { throw new Error("no storage"); } },
    "@/lib/episode-spec": require("../lib/episode-spec.ts"),
    "@/lib/script-check": require("../lib/script-check.ts"),
    // B1 QA is a separate pass; stub it so this test stays offline.
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/script-length": require("../lib/script-length.ts"),
    "@/lib/show-pace": require("../lib/show-pace.ts"),
    "@/lib/current-facts": require("../lib/current-facts.ts"),
    "@/lib/script-qa": { runScriptQa: async () => ({ notes: [], model: null, checked_at: "2026-01-01T00:00:00.000Z" }) },
    "@/lib/fact-check": { runFactCheck: async () => ({ notes: [], model: null, checked_at: "2026-01-01T00:00:00.000Z" }) },
    "@/lib/reputation-check": { runReputationCheck: async () => ({ grade: "A", verdict: "pass", notes: [], rewrite_guidance: null }) },
    "@/lib/limits": { showSubject: async () => null },
    "@/lib/show-kind": require("../lib/show-kind.ts"),
    "@/lib/cost-log": require("../lib/cost-log.ts"),
    "@/lib/council-runner": { runCrewForEpisode: async () => ({ ok: false, reason: "no-key", message: "" }) },
    "@/lib/research": {
      ...research,
      lookUpTopics: async (a) => {
        assert.match(a.brief, /Tonight.s top US news/);
        assert.equal(a.priority, "Be fair.");
        assert.equal(a.airDate, a.today);
        return { notes: "- Fact [1]", sources: [{ url: "https://espn.com/a", title: "A" }], model: "m", inputTokens: 5, outputTokens: 5 };
      },
    },
    // generate.ts reports manual voice failures to Sentry; this path never
    // reaches the voice step, so the hook is a no-op here.
    "@/sentry.server.config": { captureServerException: () => {} },
  });
  const out = await gen.generateEpisode("s1");
  const looked = writerDocs.find((d) => d.filename.startsWith("looked-up-"));
  assert.ok(looked, "writer got the look-up");
  assert.match(looked.content_md, /- Fact \[1\]/);
  assert.match(out.episode.show_notes, /notes\n\n\*\*Sources\*\*\n- A: https:\/\/espn\.com\/a/);
  assert.ok(calls.some((c) => /briefing_snapshot/.test(c.text) && c.values.some((v) => typeof v === "string" && v.includes("looked-up-"))), "run keeps what was looked up");
  const done = calls.find((c) => /status = 'done'|update runs set/.test(c.text) && c.values.includes(2 + research.SEARCH_COST_CENTS));
  assert.ok(done, "run cost includes the search");
});

test("the owner's 'most important' answer steers what gets looked up", () => {
  const base = { showTitle: "x", showDescription: "", brief: "y", today: "2026-11-25", timezone: "UTC" };
  assert.match(research.buildResearchPrompt({ ...base, priority: "Be fair." }).system, /most important part of this podcast is: "Be fair\."/);
  assert.ok(!research.buildResearchPrompt(base).system.includes("most important"));
});

const TRENDS = `Host: Sterling

## Format
Markets

## About the show
Weekly update of the recent sales trends in football, basketball and baseball cards.

## Setting
- Where in the world? USA
- What time period? This week

## Topics
- Topics to include Sports · Investments

## Facts & sources
- Should the host use numbers and stats? All of them
- Say where facts come from? Sometimes
130 point
eBay
Golden Auctions

## What matters most
Cards with high volatility, and reminders for major card shows.`;

test("shows about now are found from the time period or the format", () => {
  assert.equal(research.isCurrentShow(TRENDS), true);
  assert.equal(research.isCurrentShow("## Format\nNews\n"), true);
  assert.equal(research.isCurrentShow("## Format\nMarkets\n\n## Setting\n- What time period? History"), false);
  assert.equal(research.isCurrentShow("## Format\nHistory\n\n## Setting\n- What time period? History"), false);
  assert.equal(research.isCurrentShow("## Format\nOther\n\n## Setting\n- What time period? Daily (today's news)"), true);
  assert.equal(research.isCurrentShow("## Format\nMade-up story"), false);
  assert.equal(research.isCurrentShow(""), false);
});

test("a show about now gets a look-up brief built from its setup", () => {
  const brief = research.defaultResearchBrief(TRENDS, "");
  assert.match(brief, /from the last 7 days only/);
  assert.match(brief, /sales trends in football/);
  assert.match(brief, /high volatility/);
  assert.match(brief, /Topics: Sports · Investments/);
  assert.match(brief, /Where: USA/);
  assert.match(brief, /130 point, eBay, Golden Auctions/);
  assert.doesNotMatch(brief, /Should the host/);
  assert.equal(research.defaultResearchBrief("## Format\nHistory\n\n- What time period? History"), null);
  assert.match(research.defaultResearchBrief("## Format\nNews\n- What time period? Daily (today's news)", "Local news"), /last 24 hours[\s\S]*Local news/);
});

function loadGenerate(show, lookUp, onWrite, onStep = () => {}) {
  const calls = [];
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    if (/select \* from shows/.test(text)) return [show];
    if (/insert into runs/.test(text)) return [{ id: "run-1" }];
    if (/status = 'running'( and \(\? or episode_id is null\))?\s+returning id/.test(text)) return [{ id: "run-1" }];
    if (/insert into episodes/.test(text)) return [{ id: "ep-1", show_notes: values[3] }];
    return [];
  };
  const script = "Good morning. ".repeat(80).trim();
  const gen = load("lib/generate.ts", {
    ...require("./helpers/memberships-off.cjs"),
    "@/lib/db": { sql, getSql: () => ({ transaction: async () => [[]] }) },
    "@/lib/cadence": require("../lib/cadence.ts"),
    "@/lib/episode-title": require("../lib/episode-title.ts"),
    "@/lib/claude": {
      generateScript: async (args) => { onWrite(args); return { result: { title: "T", script, show_notes: "notes" }, model: "m", inputTokens: 1, outputTokens: 1 }; },
      estimateCostCents: () => 2,
      mostImportant: () => null,
    },
    "@/lib/tts": { synthesize: async () => { throw new Error("no tts"); }, estimateDurationSeconds: () => 60 },
    "@/lib/pronounce": { applyPronunciations: (s) => s, isNeverSay: () => false },
    "@/lib/storage": { getStorage: () => { throw new Error("no storage"); } },
    "@/lib/episode-spec": require("../lib/episode-spec.ts"),
    "@/lib/script-check": require("../lib/script-check.ts"),
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/script-length": require("../lib/script-length.ts"),
    "@/lib/show-pace": require("../lib/show-pace.ts"),
    "@/lib/current-facts": require("../lib/current-facts.ts"),
    "@/lib/script-qa": { runScriptQa: async () => ({ notes: [], model: null, checked_at: "2026-01-01T00:00:00.000Z" }) },
    "@/lib/cost-log": require("../lib/cost-log.ts"),
    "@/lib/council-runner": { runCrewForEpisode: async () => { onStep("check"); return { ok: false, reason: "no-key", message: "" }; } },
    "@/lib/clone-render": { startCloneRender: async () => true },
    "@/lib/start-audio": { startAudio: async () => { onStep("audio"); return true; } },
    "@/lib/fact-check": { runFactCheck: async () => ({ notes: [], model: null, checked_at: "2026-01-01T00:00:00.000Z" }) },
    "@/lib/reputation-check": { runReputationCheck: async () => ({ grade: "A", verdict: "pass", notes: [], rewrite_guidance: null }) },
    "@/lib/limits": { showSubject: async () => null },
    "@/lib/show-kind": require("../lib/show-kind.ts"),
    "@/lib/research": { ...research, lookUp, lookUpTopics: lookUp },
    "@/sentry.server.config": { captureServerException: () => {} },
  });
  return { gen, calls };
}

test("a show about now with no look-up section is still looked up and told today's date", async () => {
  const SHOW = { id: "s2", title: "Sports Card Trends", description: "", style_guide: TRENDS, target_minutes: 1, narration_mode: "external", timezone: "America/New_York" };
  let writer;
  let brief;
  const { gen, calls } = loadGenerate(SHOW, async (a) => {
    brief = a.brief;
    return { notes: "- PSA 10 sold for $100 on Dec 8 [1]", sources: [], model: "m", inputTokens: 1, outputTokens: 1 };
  }, (args) => { writer = args; });
  await gen.generateEpisode("s2");
  assert.match(brief, /last 7 days/);
  assert.ok(writer.briefings.some((d) => d.filename.startsWith("looked-up-")), "writer got fresh facts");
  assert.match(writer.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(writer.airDate, writer.today);
  assert.equal(writer.currentShow, true);
  assert.equal(writer.freshFacts, true);
  assert.ok(!calls.some((c) => c.values.some((v) => typeof v === "string" && v.startsWith("Held as a draft"))));
});

test("a show about now whose look-up fails is held as a draft, not written from memory", async () => {
  const SHOW = { id: "s3", title: "Sports Card Trends", description: "", style_guide: TRENDS, target_minutes: 1, narration_mode: "external", timezone: "UTC" };
  let writer;
  const orig = console.warn;
  console.warn = () => {};
  try {
    const { gen, calls } = loadGenerate(SHOW, async () => { throw new Error("search down"); }, (args) => { writer = args; });
    await gen.generateEpisode("s3").catch(() => {});
    assert.equal(writer.freshFacts, false, "the writer is told there are no fresh facts");
    const held = calls.find((c) => c.values.some((v) => typeof v === "string" && /^Held as a draft: no current facts/.test(v)));
    assert.ok(held, "the run notes why it was held");
    assert.ok(!calls.some((c) => c.values.includes("published")), "nothing is published");
  } finally { console.warn = orig; }
});

test("a news show with no source material is looked up even when its setup doesn't say it's news", async () => {
  const lookedUp = async (extra) => {
    let brief = null;
    const show = { id: "s5", title: "Coffee Break", description: "What officials said yesterday", style_guide: "## Format\nAirs weekdays, 15 minutes.", genres: ["news"], target_minutes: 1, narration_mode: "external", timezone: "UTC", ...extra };
    const { gen } = loadGenerate(show, async (a) => {
      brief = a.brief;
      return { notes: "- Fact [1]", sources: [], model: "m", inputTokens: 1, outputTokens: 1 };
    }, () => {});
    await gen.generateEpisode("s5");
    return brief;
  };
  assert.match(await lookedUp({}), /What officials said yesterday/);
  assert.equal(await lookedUp({ genres: ["comedy"] }), null);
  assert.equal(await lookedUp({ genres: ["sports"], style_guide: "## Setting\n- What time period? History" }), null, "sports history isn't news");
});

test("explicit auto narration queues audio even for a show configured as script-only", async () => {
  const show = { id: "s4", title: "Desk", style_guide: "", target_minutes: 1, narration_mode: "external", timezone: "UTC" };
  const { gen, calls } = loadGenerate(show, async () => { throw new Error("unexpected look-up"); }, () => {});
  await gen.generateEpisode(show.id, "auto", undefined, undefined, "run-1");
  assert.ok(calls.some(({ text, values }) => text.includes("tts_provider =") && values.includes("queued")));
});

test("a show that needs the fact check saves its script and checks it before any voice runs", async () => {
  const show = { id: "s6", title: "Desk", style_guide: "", fact_check_council: true, target_minutes: 1, narration_mode: "auto", timezone: "UTC" };
  const steps = [];
  // The fake voice throws, so reading the script aloud here would fail the run.
  const { gen } = loadGenerate(show, async () => assert.fail("no look-up"), () => {}, (s) => steps.push(s));
  await gen.generateEpisode("s6");
  assert.deepEqual(steps, ["check", "audio"]);
});

test("news and sports need a clean A and always get the fact-check crew", async () => {
  const { needsGradeA, councilRequired } = await import("../lib/research.ts");
  assert.equal(needsGradeA({ genres: ["sports"] }), true);
  assert.equal(needsGradeA({ genres: ["comedy", "news"] }), true);
  assert.equal(needsGradeA({ genres: ["history"] }), false);
  assert.equal(needsGradeA({ genres: null }), false);
  assert.equal(councilRequired({ genres: ["sports"] }), true);
});

test("isCurrentShow reads older setups that say 'Time: today' or a longer News format", async () => {
  const { isCurrentShow } = await import("../lib/show-kind.ts");
  const fiveW = "## Format\nNews report centered around the USA\n\n## Setting\n- Location: The USA\n- Time: today";
  assert.equal(isCurrentShow(fiveW), true);
  assert.equal(isCurrentShow("## Format\nNewsy comedy sketches\n\n## Setting\n- What time period? Timeless"), false);
  assert.equal(isCurrentShow("## Format\nHistory\n\n## Setting\n- What time period? Timeless"), false);
  assert.equal(isCurrentShow("## Format\nTrue crime\n- What time period? History"), false);
});
