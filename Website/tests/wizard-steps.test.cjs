const { test } = require("node:test");
const assert = require("node:assert/strict");

test("visibleSteps: format branches hide questions for other formats", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const base = { ...w.EMPTY_WIZARD };
  const allIds = w.WIZARD_STEPS.map((s) => s.id);

  const newsIds = w.visibleSteps({ ...base, format: "news" }).map((s) => s.id);
  assert.ok(newsIds.includes("news_count"));
  assert.ok(!newsIds.includes("markets_which"));
  assert.ok(!newsIds.includes("crime_which"));

  const crimeIds = w.visibleSteps({ ...base, format: "truecrime" }).map((s) => s.id);
  assert.ok(crimeIds.includes("crime_which"));
  assert.ok(crimeIds.includes("graphic"));
  assert.ok(!crimeIds.includes("news_count"));

  // Base (no format picked) hides every format branch.
  const baseIds = w.visibleSteps(base).map((s) => s.id);
  for (const id of ["news_count","markets_which","history_era","crime_which","fiction_genre","talk_bits"]) {
    assert.ok(!baseIds.includes(id), `expected ${id} hidden with no format`);
  }

  // Second-host questions only appear with host_count 2.
  const two = { ...base, host_count: 2 };
  assert.ok(w.visibleSteps(two).map((s) => s.id).includes("hosts_dynamic"));
  assert.ok(!baseIds.includes("hosts_dynamic"));

  // Required: the title, host names, how often, and a weekly show's day.
  const req = w.WIZARD_STEPS.filter((s) => s.required).map((s) => s.id);
  assert.deepEqual(req, ["title", "cadence", "air_day", "air_days", "host2_name", "host1_name"]);

  // No duplicate step ids.
  assert.equal(new Set(allIds).size, allIds.length);
});

test("composeWizardBody: groups by section and uses the special headings", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const draft = {
    title: "Test",
    host_count: 1,
    format: "news",
    answers: {
      about: "A daily rundown.",
      audience: "Casual readers",
      tone: "Calm",
      serious: "4",
      cite_sources: "Sometimes",
      news_count: "5",
      important: "Never take a side.",
      rules: "Never share listener names.",
    },
  };
  const body = w.composeWizardBody(draft);
  assert.ok(body.includes("## Format\nNews"), "format in body");
  assert.ok(body.includes("## About the show\nA daily rundown."));
  assert.ok(body.includes("## News\n"));
  assert.ok(body.includes("5/10"));
  assert.ok(body.includes("## What matters most\nNever take a side."));
  assert.ok(body.includes("## Hard rules\nNever share listener names."));
});

test("cadence and minutes helpers map wizard answers back to stored values", async () => {
  const w = await import("../lib/wizard-steps.ts");
  assert.equal(w.cadenceFromAnswer("Every day"), "daily");
  assert.equal(w.cadenceFromAnswer("Weekdays only"), "weekdays");
  assert.equal(w.cadenceFromAnswer(undefined), "manual");
  assert.equal(w.cadenceFromAnswer("Nope"), "manual");
  assert.equal(w.minutesFromLengthAnswer("About 20 minutes"), 20);
  assert.equal(w.minutesFromLengthAnswer(undefined), 10);
  assert.equal(w.formatIdFromLabel("News"), "news");
  assert.equal(w.formatIdFromLabel("not a thing"), "");
});

test("grayedChoices: conflicts gray the fighting choices; maxPicks grays the rest once reached", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const takeaway = w.WIZARD_STEPS.find((s) => s.id === "takeaway");
  // With "Laugh" picked, "Stay informed" and "A good story" gray out
  // (per the conflicts), the others stay pickable until maxPicks hits.
  let gray = w.grayedChoices(takeaway, ["Laugh"]);
  assert.ok(gray.includes("Stay informed"));
  assert.ok(gray.includes("A good story"));
  assert.ok(!gray.includes("Relax"));
  // Picking a second choice reaches maxPicks (2); everything unpicked grays.
  gray = w.grayedChoices(takeaway, ["Laugh", "Relax"]);
  assert.ok(gray.includes("Get fired up"));
  assert.ok(gray.includes("Learn something"));
});

test("readMulti/writeMulti round-trip picks", async () => {
  const w = await import("../lib/wizard-steps.ts");
  assert.deepEqual(w.readMulti(w.writeMulti(["Politics", "Tech"])), ["Politics", "Tech"]);
  assert.deepEqual(w.readMulti(""), []);
  assert.deepEqual(w.readMulti(undefined), []);
});

test("composeWizardBody includes the format header even with no content answers", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const body = w.composeWizardBody({ title: "T", host_count: 1, format: "history", answers: {} });
  assert.match(body, /^## Format\nHistory\b/);
});

test("brandedTitle: no N.E.O.N. prefix; strips a stray dash-prefix from old shows", async () => {
  const w = await import("../lib/wizard-steps.ts");
  // The owner's title is used as-is now (jimmy, Nov 26).
  assert.equal(w.brandedTitle("Sunday Morning Markets"), "Sunday Morning Markets");
  assert.equal(w.brandedTitle("  Sunday Morning Markets  "), "Sunday Morning Markets");
  // Old N.E.O.N. - dash prefixes get cleaned off.
  assert.equal(w.brandedTitle("N.E.O.N. - Sunday Morning Markets"), "Sunday Morning Markets");
  assert.equal(w.brandedTitle("neon - rebel news"), "rebel news");
  assert.equal(w.brandedTitle("NEON — Daily"), "Daily");
  // "NEON Daily" has no dash — it's a real title the owner wrote, keep it.
  assert.equal(w.brandedTitle("NEON Daily"), "NEON Daily");
});

test("wizardChapters: chapters in book order, hosts last, Host 2 only for two hosts", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const one = w.wizardChapters({ ...w.EMPTY_WIZARD, host_count: 1, format: "news" });
  assert.deepEqual(one.map((c) => c.chapter.id), ["basics", "audience", "content", "style", "episodes", "final", "hosts"]);
  assert.ok(!one.at(-1).steps.some((s) => s.tab === "host2"));
  assert.ok(one.find((c) => c.chapter.id === "content").steps.some((s) => s.id === "news_count"), "per-format questions land in Content");
  const two = w.wizardChapters({ ...w.EMPTY_WIZARD, host_count: 2, format: "news" });
  const hostIds = two.at(-1).steps.map((s) => s.id);
  assert.ok(hostIds.indexOf("anything_host1") < hostIds.indexOf("host2_preset"), "Host 1 before Host 2");
  for (const id of ["hosts_dynamic", "hosts_disagree", "hosts_segments", "anything_host2"]) assert.ok(hostIds.includes(id));
  const all = two.flatMap((c) => c.steps.map((s) => s.id));
  assert.equal(new Set(all).size, w.visibleSteps({ ...w.EMPTY_WIZARD, host_count: 2, format: "news" }).length, "every visible step appears once");
});


test("reviewLines: shows filled answers only, with short previews", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const draft = {
    title: "Weekly Tech",
    host_count: 1,
    format: "news",
    answers: {
      about: "A weekly rundown of the biggest tech moves. Short and sharp.",
      serious: "4",
      cite_sources: "Sometimes",
    },
  };
  const lines = w.reviewLines(draft);
  const byId = Object.fromEntries(lines.map(({ step, line }) => [step.id, line]));
  // title and about are filled; empty answers are skipped.
  assert.equal(byId.title, "Weekly Tech");
  assert.equal(byId.about, "A weekly rundown of the biggest tech moves. Short and sharp.");
  // Scale renders as "N out of M".
  assert.match(byId.serious, /4 out of 5/);
  // Empty ids never appear.
  assert.ok(!("audience" in byId));
});

test("length step is back on the Show tab and minutesFromLengthAnswer still parses it", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const length = w.WIZARD_STEPS.find((s) => s.id === "length");
  assert.ok(length, "length step exists");
  assert.equal(length.section, "Episode shape");
  assert.ok((length.choices || []).includes("About 10 minutes"));
  assert.equal(w.minutesFromLengthAnswer("About 20 minutes"), 20);
  // It belongs to the Show tab (no explicit tab => defaults to show).
  const chapters = w.wizardChapters({ ...w.EMPTY_WIZARD, host_count: 1, format: "news" });
  assert.ok(chapters.find((c) => c.chapter.id === "episodes").steps.some((s) => s.id === "length"));
});

test("wizard progress counts only visible steps, in order, and full review answers", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const draft = { ...w.EMPTY_WIZARD, host_count: 1, format: "news" };
  const order = w.wizardChapters(draft).flatMap((c) => c.steps);
  order.forEach((s, i) => assert.deepEqual(w.wizardProgress(draft, s.id), { current: i + 1, total: order.length }));
  assert.equal(w.wizardProgress(draft, "title").current, 1);
  // The last host question is the last step, not somewhere in the middle.
  assert.equal(w.wizardProgress(draft, "anything_host1").current, order.length);
  const lines = w.reviewLines({
    ...w.EMPTY_WIZARD,
    title: "Test",
    format: "news",
    answers: { about: "Never take a political side. Never share listener names." },
  });
  assert.equal(lines.find(({ step }) => step.id === "about")?.line, "Never take a political side. Never share listener names.");
});

test("who's going lands in the brief under its own heading", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const body = w.composeWizardBody({ ...w.EMPTY_WIZARD, title: "T", answers: { whos_going: "Me, Sarah, Ava and Leo" } });
  assert.match(body, /## Who's going\nMe, Sarah, Ava and Leo/);
});

test("missingRequired flags an empty host name so Create can't fail on it", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const draft = { ...w.EMPTY_WIZARD, title: "T", host_count: 2, answers: { ...w.EMPTY_WIZARD.answers, host1_name: "Maya", cadence: "Every day" } };
  assert.deepEqual(w.missingRequired(draft).map((s) => s.id), ["host2_name"]);
  assert.deepEqual(w.missingRequired({ ...draft, host_count: 1 }).map((s) => s.id), []);
});

test("the wizard asks for a schedule, and the time only when it isn't manual", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const base = { ...w.EMPTY_WIZARD };
  const ids = (d) => w.visibleSteps(d).map((s) => s.id);
  assert.ok(ids(base).includes("cadence"));
  assert.ok(!ids(base).includes("schedule_time"));
  assert.ok(!ids({ ...base, answers: { cadence: "Manually" } }).includes("schedule_time"));
  assert.ok(ids({ ...base, answers: { cadence: "Every day" } }).includes("schedule_time"));
  // The schedule goes on the show row, not into the writer's brief.
  const body = w.composeWizardBody({ ...base, answers: { cadence: "Every day", schedule_time: "07:00" } });
  assert.doesNotMatch(body, /Every day|07:00/);
  for (const t of w.SCHEDULE_TIMES) assert.match(t, /^([01]\d|2[0-3]):[0-5]\d$/);
});

test("the release-time question follows How often? in Episodes, so it is never skipped", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const draft = { ...w.EMPTY_WIZARD, host_count: 1, format: "news", answers: { ...w.EMPTY_WIZARD.answers, cadence: "Every day" } };
  const episodes = w.wizardChapters(draft).find((c) => c.chapter.id === "episodes").steps.map((s) => s.id);
  assert.equal(episodes.indexOf("schedule_time"), episodes.indexOf("cadence") + 1);
  const order = w.wizardChapters(draft).flatMap((c) => c.steps.map((s) => s.id));
  assert.ok(order.indexOf("schedule_time") > order.indexOf("cadence"), "time comes after cadence in the walk");
  const place = w.wizardChapters({ ...draft, answers: { ...draft.answers, where: "A state, city or ZIP" } });
  assert.ok(place.find((c) => c.chapter.id === "audience").steps.some((s) => s.id === "where_detail"), "place detail stays in Audience");
});

test("How often? must be answered, and a weekly show asks which day", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const draft = { ...w.EMPTY_WIZARD, title: "T", host_count: 1, answers: { ...w.EMPTY_WIZARD.answers, host1_name: "Maya" } };
  assert.deepEqual(w.missingRequired(draft).map((s) => s.id), ["cadence"]);
  const weekly = { ...draft, answers: { ...draft.answers, cadence: "Once a week" } };
  assert.deepEqual(w.missingRequired(weekly).map((s) => s.id), ["air_day"]);
  const ids = w.visibleSteps(weekly).map((s) => s.id);
  assert.ok(ids.indexOf("air_day") > ids.indexOf("cadence") && ids.indexOf("air_day") < ids.indexOf("schedule_time"));
  assert.ok(!w.visibleSteps({ ...draft, answers: { cadence: "Every day" } }).some((s) => s.id === "air_day"));
  assert.equal(w.weekdayFromAnswer("Monday"), 1);
  assert.equal(w.weekdayFromAnswer("Sunday"), 7);
  assert.equal(w.weekdayFromAnswer(""), null);
  // The relabelled choice and old saved drafts both still mean twice a week.
  assert.equal(w.cadenceFromAnswer("Twice a week (Mon & Thu)"), "twice_weekly");
  assert.equal(w.cadenceFromAnswer("Twice a week"), "twice_weekly");
});

test("the release time takes any minute, like 5:01", async () => {
  const w = await import("../lib/wizard-steps.ts");
  assert.equal(w.cleanScheduleTime("5:01"), "05:01");
  assert.equal(w.cleanScheduleTime("05:01"), "05:01");
  assert.equal(w.cleanScheduleTime("17:30"), "17:30");
  assert.equal(w.cleanScheduleTime("24:00"), "");
  assert.equal(w.cleanScheduleTime("5:61"), "");
  assert.equal(w.cleanScheduleTime("5pm"), "");
  assert.equal(w.WIZARD_STEPS.find((s) => s.id === "schedule_time").type, "time");
});

test("pick-your-days: 'On days I pick' asks for days and maps to ISO weekdays", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const d = { ...w.EMPTY_WIZARD, answers: { cadence: "On days I pick" } };
  assert.equal(w.cadenceFromAnswer("On days I pick"), "days");
  const ids = w.visibleSteps(d).map((s) => s.id);
  assert.ok(ids.includes("air_days"));
  assert.ok(!ids.includes("air_day"));
  assert.ok(ids.includes("schedule_time"));
  assert.deepEqual(w.missingRequired(d).map((s) => s.id).filter((id) => id === "air_days"), ["air_days"]);
  assert.deepEqual(w.weekdaysFromAnswer("Sunday · Monday · Wednesday"), [1, 3, 7]);
  assert.deepEqual(w.weekdaysFromAnswer(""), []);
});

test("narrator: a one-host show can skip the host name", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const blank = { ...w.EMPTY_WIZARD, title: "T", answers: { cadence: "Manually" } };
  assert.ok(!w.missingRequired(blank).some((s) => s.id === "host1_name"));
  assert.equal(w.wizardHost(blank, 1).name, w.NARRATOR_NAME);
  assert.match(w.composeWizardBody(blank), /## Narrator/);

  const narr = { ...blank, answers: { ...blank.answers, host1_role: w.HOST_ROLE_NARRATOR, host1_name: "Maya" } };
  assert.ok(!w.visibleSteps(narr).some((s) => s.id === "host1_name"));
  assert.equal(w.wizardHost(narr, 1).name, w.NARRATOR_NAME);

  const named = { ...blank, answers: { ...blank.answers, host1_role: w.HOST_ROLE_NAMED, host1_name: "Maya" } };
  assert.equal(w.wizardHost(named, 1).name, "Maya");
  assert.doesNotMatch(w.composeWizardBody(named), /## Narrator/);

  // Two hosts still need both names (lines are labeled by speaker).
  const two = { ...blank, host_count: 2 };
  const missing = w.missingRequired(two).map((s) => s.id);
  assert.ok(missing.includes("host1_name") && missing.includes("host2_name"));
  assert.ok(!w.visibleSteps(two).some((s) => s.id === "host1_role"));
});

test("show plan: an edit on the review screen wins over the built plan", async () => {
  const w = await import("../lib/wizard-steps.ts");
  const d = { ...w.EMPTY_WIZARD, title: "T", answers: { about: "Cats" } };
  assert.equal(w.wizardBrief(d), w.composeWizardBody(d));
  const edited = { ...d, answers: { ...d.answers, [w.BRIEF_EDIT_KEY]: "  ## About\nDogs  " } };
  assert.equal(w.wizardBrief(edited), "## About\nDogs");
  // The edit keys never leak into the built plan.
  assert.doesNotMatch(w.composeWizardBody(edited), /Dogs/);
});
