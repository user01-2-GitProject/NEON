// jimmy, Dec 24: "History needs a B". You Play To Win The Game (sports +
// history) and Never Hurt a Fly (true crime + news) stayed drafts because the
// crew flagged true history facts as "not in the sources". Current news and
// sports still need an A; history and true crime go out on a B, and a fact
// the crew finds wrong still holds them.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");

const fc = () => import("../lib/fact-check.ts");
const research = () => import("../lib/research.ts");
const dates = () => import("../lib/date-check.ts");

const flag = (persona, kind, message) => ({ persona, kind, message, excerpt: message });
const unsupported = flag("scholar", "unsupported", "Not in the source material");
const wrong = flag("quickdraw", "wrong", "Wrong final score");

test("only current news and sports need an A", async () => {
  const { needsGradeA, councilRequired } = await research();
  assert.equal(needsGradeA({ genres: ["news"] }), true);
  assert.equal(needsGradeA({ genres: ["sports", "entertainment"] }), true);
  assert.equal(needsGradeA({ genres: ["sports", "history", "entertainment"] }), false);
  assert.equal(needsGradeA({ genres: ["true-crime", "news"] }), false);
  // They still always get the crew.
  assert.equal(councilRequired({ genres: ["sports", "history"] }), true);
  assert.equal(councilRequired({ genres: ["true-crime", "news"] }), true);
});

test("a history script with only unsourced claims passes on a B", async () => {
  const { councilVerdict, gradeScript, validateCouncilSubmission } = await fc();
  const s = { upheld: [unsupported], dismissed: [] };
  assert.equal(councilVerdict(s), "fail");
  assert.equal(councilVerdict(s, false, true), "pass");
  const checked = validateCouncilSubmission({
    members: [{ persona: "quickdraw", model: "m", notes: [] }, { persona: "scholar", model: "m", notes: [] }], ...s, verdict: "pass", tags: [], added_sources: [],
  }, false, true);
  assert.equal(checked.ok, true, checked.error);
  assert.equal(gradeScript(checked.value, []).score, "B");
});

test("a wrong fact still fails a history script, and strict shows stay strict", async () => {
  const { councilVerdict } = await fc();
  assert.equal(councilVerdict({ upheld: [unsupported, wrong], dismissed: [] }, false, true), "fail");
  assert.equal(councilVerdict({ upheld: [unsupported], dismissed: [] }, true, true), "fail");
});

test("a clean pass is still an A", async () => {
  const { gradeScript } = await fc();
  const s = { members: [], upheld: [], dismissed: [], verdict: "pass", tags: [], added_sources: [] };
  assert.equal(gradeScript(s, []).score, "A");
});

test("'on this Sunday' in a story isn't read as the air day", async () => {
  const { checkDates, airDateIn } = await dates();
  const air = airDateIn("America/New_York", new Date("2026-12-24T17:00:00Z"));
  assert.deepEqual(checkDates("On this Sunday, NBC's lineup included the film Heidi.", air), []);
  assert.equal(checkDates("Happy Sunday, everyone!", air).length, 1);
});

// The script review SQL, run on real SQLite: a B lets a history show be read
// aloud, a B on current news doesn't.
test("script review lets a B through for history and true crime only", async () => {
  const { scriptReview } = await import("../lib/script-review.ts");
  const db = new DatabaseSync(":memory:");
  db.exec(`
    create table shows (id text primary key, genres text, fact_check_council integer);
    create table runs (id text primary key, show_id text, episode_id text, error text, fact_check text, started_at text, finished_at text);
  `);
  const sql = async (strings, ...values) => db.prepare(strings.join("?")).all(...values.map((v) => v ?? null));
  const fcB = JSON.stringify({ council: { verdict: "pass" }, grade: { score: "B" } });
  const cases = [
    ["yptwtg", '["sports","history","entertainment"]', "passed"],
    ["nhaf", '["true-crime","news"]', "passed"],
    ["news", '["news"]', "held"],
    ["sports", '["sports"]', "held"],
  ];
  for (const [id, genres] of cases) {
    db.prepare("insert into shows values (?, ?, 1)").run(id, genres);
    db.prepare("insert into runs values (?, ?, ?, null, ?, '2026-12-24T17:00:00Z', '2026-12-24T17:05:00Z')").run(`r-${id}`, id, `e-${id}`, fcB);
  }
  for (const [id, , expected] of cases) assert.equal(await scriptReview(`r-${id}`, sql), expected, id);
});
