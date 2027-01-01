// Synthetic source fixtures must not perform real DNS lookups.
const dnsMock = require("node:dns/promises");
const { mock: sourceMock, after: afterSourceTests } = require("node:test");
const { syncBuiltinESMExports } = require("node:module");
sourceMock.method(dnsMock, "lookup", async () => [{ address: "93.184.216.34", family: 4 }]);
syncBuiltinESMExports();
afterSourceTests(() => { sourceMock.restoreAll(); syncBuiltinESMExports(); });
// A show made from the four questions is about one exact thing. These tests
// follow one made-up show from its look-up to the review that lets it out.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const { searchStories, readGdelt, readHackerNews, plainSearch } = require("../lib/story-search.ts");
const src = require("../lib/free-sources.ts");
const kind = require("../lib/show-kind.ts");
const review = require("../lib/reputation-check.ts");
const research = require("../lib/research.ts");
const claude = require("../lib/claude.ts");

const PLAN = (language) => `Host: Vera

## About the show
odd new uses for old sewing machines

## In the owner's words
The owner has changed lines below since writing these, so what's below wins.
- Also: a variety, like boats, art, robots

## The target
Real things people are making with old sewing machines right now. It skips fashion week and company earnings.

## Setting
- What time period? This week

## Voice & style
Warm and nosy.
Language: ${language}.

## How each host talks
### Vera
68, repaired machines for forty years.

## Look up before each episode
New projects from the past week or two that use old sewing machines. Name the maker.
`;
const CLEAN = PLAN("keep it clean");
const ROUGH = PLAN("explicit is fine");

const now = new Date();
const iso = now.toISOString();
const compact = iso.replace(/[-:]/g, "").replace(/\.\d+/, "");
const hn = (...hits) => JSON.stringify({ hits: hits.map(([title, url]) => ({ title, url, created_at: iso, story_text: null })) });
const gdelt = (...articles) => JSON.stringify({ articles: articles.map(([title, url]) => ({ title, url, seendate: compact })) });
const page = (text) => `<html><body><article><p>${text.repeat(8)}</p></article></body></html>`;

const realFetch = globalThis.fetch;
const realWarn = console.warn;
beforeEach(() => { console.warn = () => {}; process.env.LLM_PROVIDER = "openrouter"; process.env.OPENROUTER_API_KEY = "test"; });
afterEach(() => { globalThis.fetch = realFetch; console.warn = realWarn; });

test("a search reads both services, takes turns, and drops what can't be opened", async () => {
  const urls = [];
  globalThis.fetch = async () => new Response("", { status: 500 });
  const waits = [];
  const got = await searchStories(["sail loft machine", "embroidery robot"], 10, {
    wait: async (ms) => { waits.push(ms); },
    doFetch: async (url) => {
      urls.push(String(url));
      if (String(url).includes("algolia")) return new Response(String(url).includes("sail") ? hn(["Sail one", "https://boats.test/1"], ["Sail two", "https://boats.test/2"], ["Local", "http://127.0.0.1/x"]) : hn(["Robot one", "https://robots.test/1"]));
      return new Response(gdelt(["Paper", "https://paper.test/a"]));
    },
  });
  assert.deepEqual(got.map((h) => h.title), ["Sail one", "Paper", "Robot one", "Sail two"]);
  assert.equal(urls.filter((u) => u.includes("gdelt")).length, 2);
  assert.ok(waits.every((ms) => ms >= 5000), "GDELT is asked at most once every five seconds");
});

test("a search service that is down or answers rubbish leaves the others standing", async () => {
  globalThis.fetch = async () => new Response("", { status: 500 });
  const got = await searchStories(["quilt"], 10, { wait: async () => {}, doFetch: async (url) => {
    if (String(url).includes("algolia")) return new Response(hn(["Quilt bot", "https://quilts.test/1"]));
    return new Response("busy", { status: 429 });
  } });
  assert.deepEqual(got.map((h) => h.title), ["Quilt bot"]);
  assert.deepEqual(readGdelt("Please limit requests"), []);
  assert.deepEqual(readHackerNews(null), []);
  assert.equal(plainSearch('sewing" sourcelang:any (x OR y)'), "sewing sourcelang any x OR y");
});

test("sites that keep AI readers out aren't read when a search finds them", async () => {
  assert.equal(src.keepsAiOut("User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin"), true);
  assert.equal(src.keepsAiOut("User-agent: GPTBot\nDisallow: /private\n\nUser-agent: *\nDisallow:"), false);
  assert.equal(src.keepsAiOut("User-agent: BadBot\nDisallow: /"), false);
  const h = (url) => ({ title: "T", url, from: "x", date: iso, summary: "" });
  const docs = await src.readPages([h("https://shut.test/a"), h("https://open.test/a")], async (url) => {
    if (url === "https://shut.test/robots.txt") return new Response("User-agent: ClaudeBot\nDisallow: /");
    if (url.endsWith("robots.txt")) return new Response("");
    return new Response(page("A retired mechanic turned a treadle machine into a drawing robot. "));
  }, { searched: true });
  assert.deepEqual(docs.map((d) => d.url), ["https://open.test/a"]);
});

test("the target of these shows is read from their setup; other shows have none", () => {
  const target = research.showTarget(CLEAN);
  assert.match(target, /It skips fashion week/);
  assert.match(target, /a variety, like boats/);
  assert.doesNotMatch(target, /The owner has changed lines/);
  assert.equal(research.showTarget("## About the show\nMarkets"), "");
  assert.equal(research.searchDays("the past week or two"), 15);
  assert.equal(research.searchDays("what happened today"), 4);
});

/** The AI, the search and the web for one look-up. `fits` answers each choice. */
function world(fits) {
  const seen = { prompts: [], searched: [] };
  let choices = 0;
  let rounds = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("openrouter")) {
      const [system, user] = JSON.parse(init.body).messages.map((m) => m.content);
      seen.prompts.push(system);
      const content = /You write the web searches/.test(system) ? JSON.stringify({ searches: rounds++ ? ["treadle robot"] : ["sewing machine boat"] })
        : /You choose what/.test(system) ? JSON.stringify({ open: fits(choices++, user), wikipedia: [] })
          : "STORY: A mechanic built a drawing robot\n- It draws with thread [1]\n\n## Couldn't confirm\n- Any boats: no results found.";
      return Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0 } });
    }
    if (url.includes("algolia")) {
      seen.searched.push(new URL(url).searchParams.get("query"));
      return new Response(hn(...Array.from({ length: 6 }, (_, i) => [`${seen.searched.length}-${i} thread robot`, `https://makers.test/${seen.searched.length}-${i}`])));
    }
    if (url.includes("makers.test") && !url.endsWith("robots.txt")) return new Response(page("A retired mechanic turned a treadle machine into a drawing robot. "));
    return new Response("", { status: 404 });
  };
  return seen;
}
const ARGS = { showTitle: "Loose Threads", showDescription: "Old machines, new jobs", brief: "New projects from the past week or two", today: iso.slice(0, 10), timezone: "UTC", target: research.showTarget(CLEAN) };

test("too little that fits sends it back to search in other words, before anything is written", async () => {
  const seen = world((n) => (n === 0 ? [1] : [1, 2, 3, 4, 5, 6]));
  const got = await research.lookUp(ARGS);
  assert.deepEqual(seen.searched, ["sewing machine boat", "treadle robot"]);
  assert.match(seen.prompts.find((p) => /found too little that fits/.test(p)), /sewing machine boat/);
  assert.ok(seen.prompts.filter((p) => /You choose what|You are the researcher/.test(p)).every((p) => /What the show leaves out stays out/.test(p)));
  assert.doesNotMatch(got.notes, /Couldn't confirm|no results/);
  assert.equal(got.sources.length, 1);
});

test("a longer episode's look-ups go into the stories already found, without searching again", async () => {
  const seen = world(() => [1, 2, 3, 4, 5, 6]);
  const got = await research.lookUpTopics(ARGS, { minutes: 15 });
  assert.equal(seen.searched.length, 1);
  assert.ok(got.lookUps >= 2);
  assert.doesNotMatch(got.notes, /Couldn't confirm/);
});

test("when nothing fits, no episode is made from other news", async () => {
  const seen = world(() => []);
  await assert.rejects(research.lookUp(ARGS), /anything new that fits this show/);
  assert.equal(seen.searched.length, 2);
});

test("each show's own language choice decides how it is written and reviewed", () => {
  assert.equal(kind.showLanguage(CLEAN), "clean");
  assert.equal(kind.showLanguage(ROUGH), "rough");
  assert.equal(kind.showLanguage("## Voice & style\nWarm"), null);
  const args = { showTitle: "Loose Threads", showDescription: "", targetMinutes: 10, briefings: [], hosts: [{ name: "Vera", voice: "x" }], lookedUp: true };
  assert.match(claude.buildPrompt({ ...args, styleGuide: CLEAN, language: "clean" }).system, /no swear words and no slurs/);
  assert.doesNotMatch(claude.buildPrompt({ ...args, styleGuide: ROUGH, language: "rough" }).system, /no swear words/);
  const prompt = (rules) => review.buildReputationPrompt("s", "b", "t", "d", "2026-12-30", rules).system;
  assert.match(prompt({ language: "rough" }), /never lower the grade or write a note for them/);
  assert.match(prompt({ language: "clean" }), /can't go out/);
  assert.match(prompt({ language: null }), /a legal risk/);
  assert.doesNotMatch(prompt(undefined), /must_fix/);
});

test("the review says what can't go out, and a passing grade doesn't hide it", async () => {
  const answer = (o) => async () => Response.json({ choices: [{ message: { content: JSON.stringify(o) } }] });
  const run = (o, rules) => review.runReputationCheck({ script: "s", briefingSnapshot: "", showTitle: "t", showDescription: "", rules, config: { openRouterApiKey: "k" }, fetchImpl: answer(o) });
  const found = await run({ grade: "B", notes: [], must_fix: ["Say 'an insult' instead of the word."] }, { language: "clean" });
  assert.equal(found.verdict, "revise");
  assert.match(review.unsettled(found), /an insult/);
  assert.match(review.fixNotesFor(found), /- Say 'an insult'/);
  // Every other show keeps the review it had.
  assert.equal((await run({ grade: "B", notes: [], must_fix: ["x"] })).verdict, "pass");
  assert.equal(review.unsettled(await run({ grade: "C", notes: [], rewrite_guidance: "Tidy the timeline." }, { language: "rough" })), null);
});

test("nobody says quote", () => {
  assert.equal(claude.unspokenQuotes("He said it was in a, quote, terrible state, quote."), 'He said it was in a "terrible state".');
  assert.equal(claude.unspokenQuotes("She called it, quote, a mess, unquote, and left."), 'She called it "a mess", and left.');
  assert.equal(claude.unspokenQuotes("I asked for a quote, and he gave me a quote for the roof."), "I asked for a quote, and he gave me a quote for the roof.");
});

/** lib/generate.ts with stand-ins, up to the saved run. */
async function make(styleGuide, reviews, { member = false, official = false } = {}) {
  const show = { id: "s", title: "Loose Threads", description: "", style_guide: styleGuide, target_minutes: 1, narration_mode: "external", timezone: "UTC", genres: [], is_official: official };
  const lookedUp = [];
  const written = [];
  const errors = [];
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    for (const v of values) if (typeof v === "string" && /Held by|Reputation:/.test(v)) errors.push(v);
    if (/select \* from shows/.test(text)) return [show];
    if (/insert into runs|update runs set/.test(text)) return [{ id: "run" }];
    if (/insert into episodes/.test(text)) return [{ id: "ep" }];
    return [];
  };
  const none = { notes: [], model: null, checked_at: "" };
  const found = { notes: "- It draws [1]", sources: [], model: "m", inputTokens: 1, outputTokens: 1 };
  const stubs = {
    ...require("./helpers/memberships-off.cjs"),
    "@/lib/db": { sql, getSql: () => ({}) },
    "@/lib/claude": { generateScript: async (a) => { written.push(a); return { result: { title: "T", script: "A fine day. ".repeat(60).trim(), show_notes: "n" }, model: "m", inputTokens: 1, outputTokens: 1 }; }, estimateCostCents: () => 1, mostImportant: () => null },
    "@/lib/tts": { estimateDurationSeconds: () => 60 },
    "@/lib/storage": {}, "@/lib/council-runner": {}, "@/lib/clone-render": {}, "@/lib/start-audio": {},
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/script-qa": { runScriptQa: async () => none },
    "@/lib/fact-check": { runFactCheck: async () => none },
    "@/lib/writer-examples": { examplesFor: async () => "" },
    "@/lib/reputation-check": { ...review, runReputationCheck: async () => reviews.shift() },
    "@/lib/limits": { showSubject: async () => ({ isOwner: !member }) },
    "@/lib/research": { ...research, researchBrief: () => "x", lookUp: async (a) => { lookedUp.push(a); return found; }, lookUpTopics: async (a) => { lookedUp.push(a); return found; } },
    "@/sentry.server.config": { captureServerException: () => {} },
  };
  const mod = { exports: {} };
  const js = ts.transpileModule(readFileSync("lib/generate.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "module", "exports", js)((name) => stubs[name] ?? (name.startsWith("@/") ? require(`../${name.slice(2)}.ts`) : require(name)), mod, mod.exports);
  await mod.exports.generateEpisode("s");
  return { written, errors, lookedUp };
}
const revise = (over = {}) => ({ verdict: "revise", grade: "C", notes: [], rewrite_guidance: "Fix item two.", model: "r", checked_at: "", ...over });
const pass = { verdict: "pass", grade: "A", notes: [], model: "r", checked_at: "" };

test("what can't go out is rewritten twice, then the episode is held", async () => {
  const bad = () => revise({ must_fix: ["Don't say the word in item two."] });
  const held = await make(CLEAN, [bad(), bad(), bad()]);
  assert.equal(held.written.length, 3);
  assert.match(held.written[1].fixNotes, /Don't say the word in item two/);
  assert.ok(held.errors.some((e) => /^Held by reputation manager: this still has to change\. Don't say the word/.test(e)));

  const fixed = await make(CLEAN, [bad(), pass]);
  assert.equal(fixed.written.length, 2);
  assert.ok(!fixed.errors.some((e) => /^Held/.test(e)));
});

test("a C with nothing that must change gets its one rewrite and goes out", async () => {
  const r = await make(ROUGH, [revise(), revise()]);
  assert.equal(r.written.length, 2);
  assert.ok(!r.errors.some((e) => /^Held/.test(e)));
});

test("a member's older show is held too; NEON's own older shows work as before", async () => {
  const old = "## About the show\nBoats";
  const bad = () => revise({ must_fix: ["Take out the address."] });
  assert.ok((await make(old, [bad(), bad(), bad()], { member: true })).errors.some((e) => /^Held.*Take out the address/.test(e)));
  const own = await make(old, [bad(), bad()]);
  assert.equal(own.written.length, 2);
  assert.ok(!own.errors.some((e) => /^Held/.test(e)));
});

test("an AI that thinks until it has no room left is asked again without the thinking", async () => {
  world(() => [1, 2, 3, 4, 5, 6]);
  const inner = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (input, init) => {
    if (String(input).includes("openrouter")) {
      const body = JSON.parse(init.body);
      sent.push(body);
      // Every first try comes back empty, as on Dec 30.
      if (sent.length % 2) return Response.json({ choices: [{ message: { content: "" } }], usage: { cost: 0 } });
    }
    return inner(input, init);
  };
  const got = await research.lookUp(ARGS);
  assert.equal(got.sources.length, 1);
  const notes = sent.filter((b) => /You are the researcher/.test(b.messages[0].content));
  assert.ok(notes[0].max_tokens >= 16_000);
  assert.deepEqual(notes.at(-1).reasoning, { enabled: false });
});

test("the website checks its own search once a day and keeps what came back", async () => {
  const { useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  const { getSettings } = require("../lib/settings.ts");
  const { checkStorySearch, SEARCH_CHECK_SETTING } = require("../lib/story-search-check.ts");
  useDriver(createSqliteClient(":memory:"));
  try {
    const search = async () => [{ title: "Signs", url: "https://a.test/1", from: "a.test", date: iso, summary: "", by: "hacker news" }];
    assert.equal(await checkStorySearch(search), true);
    assert.equal(await checkStorySearch(search), false);
    const kept = JSON.parse((await getSettings())[SEARCH_CHECK_SETTING]);
    assert.deepEqual(kept.by, { "hacker news": 1 });
    assert.deepEqual(kept.first, ["a.test: Signs"]);
  } finally {
    useDriver(null);
  }
});

test("NEON's own shows are never stopped or held by any of this, whatever their setup says", async () => {
  const bad = () => revise({ must_fix: ["Change item two."] });
  // member: the owner couldn't be read, which counts as a member's show.
  for (const [setup, member] of [["## About the show\nMarkets", false], ["## About the show\nMarkets", true], [CLEAN, true]]) {
    const r = await make(setup, [bad(), bad(), bad()], { member, official: true });
    assert.equal(r.written.length, 2, "one rewrite, as before");
    assert.ok(!r.errors.some((e) => /^Held/.test(e)));
    assert.ok(r.errors.some((e) => /Reputation: grade C/.test(e)), "the problem is still noted");
    assert.ok(r.lookedUp.every((a) => a.target === undefined));
  }
  const ours = await make(CLEAN, [pass]);
  assert.ok(ours.lookedUp.every((a) => /sewing machines/.test(a.target)));
});
