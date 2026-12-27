const { test } = require("node:test");
const assert = require("node:assert/strict");

test("show card: only the name is required", async () => {
  const c = await import("../lib/show-card.ts");
  assert.deepEqual(c.showCardProblems(c.EMPTY_SHOW_CARD), ["Give your show a name."]);
  assert.deepEqual(c.showCardProblems({ ...c.EMPTY_SHOW_CARD, title: "X" }), []);
});

test("show card: spec passes the server validator and keeps the plan headings", async () => {
  const c = await import("../lib/show-card.ts");
  const spec = await import("../lib/show-spec.ts");
  const d = {
    ...c.EMPTY_SHOW_CARD,
    title: "District Daily Dose",
    genres: ["sports", "news", "bogus"],
    hosts: [{ name: "Sonny", voice: "sterling" }, { name: "Coach", voice: "jack" }],
    text: { location: "DC", time_period: "Today", about: "DC sports.", host1: "Old school.", host2: "Loud.", together: "Banter.", rules: "Never bet." },
  };
  const s = c.showCardSpec(d, "America/Detroit");
  assert.deepEqual(spec.validateShowSpec(spec.coerceShowSpec(s)), []);
  assert.equal(s.tagline, "DC sports.");
  assert.deepEqual(s.genres, ["news"]);
  assert.equal(s.category, "news");
  assert.equal(s.hosts.length, 2);
  assert.match(s.body, /^Hosts: Sonny, Coach/);
  assert.ok(s.body.includes("## Setting\n- Location: DC\n- Time: Today"));
  for (const h of ["## About the show", "## Host 1", "## Host 2", "## Hosts", "## Hard rules"]) assert.ok(s.body.includes(h), h);
});

test("show card: no host name makes a narrator and drops two-host boxes", async () => {
  const c = await import("../lib/show-card.ts");
  const s = c.showCardSpec({ ...c.EMPTY_SHOW_CARD, title: "Solo", text: { host2: "x", together: "y" } }, "");
  assert.deepEqual(s.hosts.map((h) => h.name), ["Narrator"]);
  assert.match(s.body, /## Narrator/);
  assert.ok(!s.body.includes("## Host 2"));
  assert.equal(s.timezone, "America/New_York");
});

test("show card: show type pills write a Show type section", async () => {
  const c = await import("../lib/show-card.ts");
  const doc = c.showCardBody({ ...c.EMPTY_SHOW_CARD, title: "A", show_type: "documentary" });
  assert.match(doc, /## Show type\nDocumentary style/);
  const other = c.showCardBody({ ...c.EMPTY_SHOW_CARD, title: "A", show_type: "other", show_type_other: "Call-in advice" });
  assert.match(other, /## Show type\nCall-in advice/);
  assert.ok(!c.showCardBody({ ...c.EMPTY_SHOW_CARD, title: "A", show_type: "other" }).includes("Show type"));
});

test("show card: day boxes set the schedule", async () => {
  const c = await import("../lib/show-card.ts");
  const spec = await import("../lib/show-spec.ts");
  const base = { ...c.EMPTY_SHOW_CARD, title: "A" };
  assert.equal(c.showCardSpec(base, "").cadence, "manual");
  assert.ok(c.showCardProblems({ ...base, days: [1] }).length);
  assert.ok(c.showCardProblems({ ...base, time: "06:30" }).length);
  assert.deepEqual(c.showCardProblems({ ...base, days: [1], time: "06:30" }), []);
  assert.match(c.showCardSpec({ ...base, text: { anything: "End with trivia" } }, "").body, /End with trivia/);
  assert.equal(c.showCardSpec({ ...base, days: [1, 3] }, "").cadence, "manual"); // no time yet
  const s = c.showCardSpec({ ...base, days: [3, 1], time: "06:30" }, "America/Detroit");
  assert.equal(s.cadence, "days");
  assert.deepEqual(s.days, [1, 3]);
  assert.equal(s.schedule_time, "06:30");
  assert.deepEqual(spec.validateShowSpec(spec.coerceShowSpec(s)), []);
  assert.equal(c.showCardSpec({ ...base, days: [1, 2, 3, 4, 5, 6, 7], time: "08:00" }, "").cadence, "daily");
});

test("show card: old or broken saved drafts are cleaned", async () => {
  const c = await import("../lib/show-card.ts");
  const d = c.cleanShowCard({ title: "A", cover: "upload", genres: ["sports", "nope"], text: { about: "b", junk: "z" }, hosts: [{ name: 3 }] });
  assert.equal(d.cover, "free");
  assert.deepEqual(d.genres, ["sports"]);
  assert.equal(d.title, "A");
  assert.deepEqual(d.text, { about: "b" });
  assert.equal(d.hosts[0].name, "");
  assert.equal(d.hosts[1].voice, "ellen");
});

test("show card: voice and facts pills write plan lines; explicit flips the flag", async () => {
  const c = await import("../lib/show-card.ts");
  const spec = await import("../lib/show-spec.ts");
  const d = {
    ...c.EMPTY_SHOW_CARD,
    title: "A",
    picks: { tone: "Playful", humor: "A lot", language: "Explicit", cite: "Always", second_person: "Yes", bogus: "x" },
    text: { style: "Like morning radio.", facts: "AP and ESPN.", shape: "7 stories." },
  };
  const s = c.showCardSpec(d, "");
  assert.ok(s.body.includes("## Voice & style\n- Tone: Playful\n- Humor: A lot\n- Language: Explicit\nLike morning radio."), s.body);
  assert.ok(s.body.includes("## Facts & sources\n- Say where facts come from: Always\nAP and ESPN."));
  assert.ok(s.body.includes("## Episode shape\n- Talk to the listener as 'you': Yes\n7 stories."));
  assert.equal(s.explicit, true);
  assert.deepEqual(spec.validateShowSpec(spec.coerceShowSpec(s)), []);
  assert.equal(c.showCardSpec({ ...d, picks: {} }, "").explicit, false);
  const clean = c.cleanShowCard({ picks: { tone: "Playful", humor: "Loads", nope: "Yes" } });
  assert.deepEqual(clean.picks, { tone: "Playful" });
});

test("show card: episode length pill sets target minutes; none picked = 10", async () => {
  const c = await import("../lib/show-card.ts");
  const base = { ...c.EMPTY_SHOW_CARD, title: "A" };
  assert.equal(base.minutes, "");
  assert.equal(c.showCardSpec(base, "").target_minutes, 10);
  assert.equal(c.showCardSpec({ ...base, minutes: "45" }, "").target_minutes, 45);
  assert.equal(c.cleanShowCard({ minutes: "7" }).minutes, "");
});

test("episode length choices top out at about 30 minutes", async () => {
  const c = await import("../lib/show-card.ts");
  const w = await import("../lib/wizard-steps.ts");
  assert.equal(Math.max(...c.CARD_LENGTHS.map(Number)), 30);
  const step = w.WIZARD_STEPS.find((s) => s.id === "length");
  assert.equal(step.choices[step.choices.length - 1], "About 30 minutes");
  assert.equal(c.cleanShowCard({ minutes: "45" }).minutes, "");
});

test("script length: the script fills what the plugs leave, at the pace the show reads", async () => {
  const l = await import("../lib/script-length.ts");
  const tts = await import("../lib/tts.ts");
  assert.deepEqual(l.targetWords(10), { target: 1650, min: 1485, max: 1815 });
  // Ten minutes with 50 seconds of plugs leaves 9:10 to talk.
  assert.equal(l.episodeWords(10, 180).target, 1650);
  const script = "word ".repeat(1650);
  assert.equal(l.estimateSecondsFromWords(script), 600);
  assert.equal(tts.estimateDurationSeconds(script, 180) + l.PLUG_SECONDS, 600);
  assert.equal(l.episodeWords(1).target, 83, "a one-minute episode still says something");
});
