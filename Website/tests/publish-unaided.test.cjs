// A finished episode goes out by itself (board card "Generator leaves
// finished episodes in draft", Dec 23). Run against real SQLite, the same
// engine as D1, so the statements themselves are what's tested:
// - uploading audio never takes a live or scheduled episode back to draft,
//   and finished audio publishes (or waits for its slot) unless a check holds it;
// - the scheduled episode then comes out at its slot with no push;
// - a show left on a slot whose episode is already made moves on, so the
//   scheduler keeps making its episodes (Booked and Cooked, Dec 23).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { DatabaseSync } = require("node:sqlite");
const ts = require("typescript");

const SHOW = "11111111-1111-4111-8111-111111111111";
const EP = "33333333-3333-4333-8333-333333333333";
const RUN = "44444444-4444-4444-8444-444444444444";
const MP3_FRAME = Buffer.from([0xff, 0xfb, 0x90, 0x00]);
const FUTURE = "2099-01-01T12:00:00.000Z";
const JSON_COLUMNS = new Set(["genres", "air_days", "fact_check"]);

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    create table shows (
      id text primary key, user_id text, title text, cadence text, schedule_time text, timezone text,
      air_days text, genres text not null default '[]', fact_check_council integer not null default 0,
      is_active integer not null default 1, next_run_at text
    );
    create table episodes (
      id text primary key, show_id text, title text, status text not null default 'draft',
      audio_url text, byte_size integer, audio_content_type text, duration_seconds integer,
      scheduled_for text, published_at text, voices text
    );
    create table runs (
      id text primary key, show_id text, episode_id text, status text, scheduled_for text,
      started_at text, error text, fact_check text
    );
    create unique index idx_runs_scheduled_slot on runs(show_id, scheduled_for) where scheduled_for is not null;
  `);
  // The app's sql tag over node:sqlite, converting values like lib/db.ts does.
  const sql = async (strings, ...values) => {
    const params = values.map((v) => (typeof v === "boolean" ? (v ? 1 : 0) : v instanceof Date ? v.toISOString() : v ?? null));
    const rows = db.prepare(strings.join("?")).all(...params);
    return rows.map((row) => {
      const out = { ...row };
      for (const k of Object.keys(out)) {
        if (JSON_COLUMNS.has(k) && typeof out[k] === "string") {
          try { out[k] = JSON.parse(out[k]); } catch {}
        }
      }
      return out;
    });
  };
  sql.query = async (text) => db.prepare(text).all();
  return { db, sql };
}

function transpile(file) {
  return ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

function realMp3Module() {
  const exports = {};
  new Function("require", "exports", transpile("lib/mp3.ts"))(() => {
    throw new Error("mp3.ts takes no imports");
  }, exports);
  return exports;
}

function uploadRoute(sql) {
  const exports = {};
  const modules = {
    "@/auth": { auth: async () => null },
    "@/lib/current-user": { currentCaller: async () => null },
    "@/lib/auth": { runsShows: () => true },
    "@/lib/require-caller": { requireCaller: async () => ({ userId: "owner-1", role: "owner", ownerApproved: true }) },
    "@/lib/db": { sql },
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/storage": { getStorage: () => ({ put: async () => {}, url: (key) => `/api/episodes/${key}/audio` }) },
    "@/lib/errors": { sanitizeError: () => "x" },
    "@/lib/clone-render": { startCloneRender: async () => true },
    "@/lib/script-review": { scriptReview: async () => "passed" },
    "@/lib/mp3": realMp3Module(),
    "@/lib/plays": { recordPlay: async () => {}, startsPlayback: () => true },
  };
  new Function("require", "exports", transpile("app/api/episodes/[id]/audio/route.ts"))((name) => {
    if (name in modules) return modules[name];
    if (name === "next/server") return require("next/server");
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

async function upload(sql) {
  const res = await uploadRoute(sql).POST(
    new Request(`https://x/api/episodes/${EP}/audio`, { method: "POST", headers: { "content-type": "audio/mpeg" }, body: MP3_FRAME }),
    { params: Promise.resolve({ id: EP }) },
  );
  assert.equal(res.status, 200);
  return (await res.json()).episode;
}

function seed(db, { show = {}, episode = {}, run = null } = {}) {
  const s = { genres: "[]", fact_check_council: 0, ...show };
  db.prepare("insert into shows (id, title, genres, fact_check_council) values (?, 'Test show', ?, ?)").run(SHOW, s.genres, s.fact_check_council);
  const e = { status: "draft", scheduled_for: null, published_at: null, ...episode };
  db.prepare("insert into episodes (id, show_id, title, status, scheduled_for, published_at) values (?, ?, 'Ep', ?, ?, ?)")
    .run(EP, SHOW, e.status, e.scheduled_for, e.published_at);
  if (run) {
    db.prepare("insert into runs (id, show_id, episode_id, status, started_at, error, fact_check) values (?, ?, ?, 'done', '2026-12-23T09:00:00.000Z', ?, ?)")
      .run(RUN, SHOW, EP, run.error ?? null, JSON.stringify(run.fact_check ?? null));
  }
}

const PASS_A = { council: { verdict: "pass" }, grade: { score: "A" } };

test("replacing a live episode's audio keeps it live", async () => {
  const { db, sql } = database();
  seed(db, { episode: { status: "published", published_at: "2026-12-23T11:30:00.000Z" } });
  const ep = await upload(sql);
  assert.equal(ep.status, "published");
  assert.equal(ep.published_at, "2026-12-23T11:30:00.000Z");
});

test("replacing a scheduled episode's audio keeps it waiting for its slot", async () => {
  const { db, sql } = database();
  seed(db, { episode: { status: "scheduled", scheduled_for: FUTURE } });
  const ep = await upload(sql);
  assert.equal(ep.status, "scheduled");
  assert.equal(ep.published_at, null);
});

test("finished audio on a passed draft waits for its slot, then comes out with no push", async () => {
  const { db, sql } = database();
  seed(db, {
    show: { genres: '["news"]', fact_check_council: 1 },
    episode: { scheduled_for: FUTURE },
    run: { fact_check: PASS_A },
  });
  assert.equal((await upload(sql)).status, "scheduled");

  // The slot comes: the one-minute cron's own statement releases it.
  db.prepare("update episodes set scheduled_for = '2000-01-01T00:00:00.000Z' where id = ?").run(EP);
  const { PUBLISH_DUE_SQL } = await import("../lib/publish-due.ts");
  assert.deepEqual((await sql.query(PUBLISH_DUE_SQL)).map((r) => r.id), [EP]);
  const [row] = await sql`select status, published_at from episodes where id = ${EP}`;
  assert.deepEqual(row, { status: "published", published_at: "2000-01-01T00:00:00.000Z" });
});

test("finished audio with no slot publishes now", async () => {
  const { db, sql } = database();
  seed(db, { run: { fact_check: null } });
  const ep = await upload(sql);
  assert.equal(ep.status, "published");
  assert.ok(ep.published_at);
});

test("a check that holds the episode still keeps it a draft", async () => {
  const cases = [
    // News without an A.
    { show: { genres: '["news"]', fact_check_council: 1 }, run: { fact_check: { council: { verdict: "pass" }, grade: { score: "B" } } } },
    // The council failed it.
    { show: { fact_check_council: 1 }, run: { fact_check: { council: { verdict: "fail" }, grade: { score: "C" } } } },
    // The reputation manager held it.
    { show: {}, run: { error: "Held by reputation manager: the script didn't pass brand review.", fact_check: null } },
    // A fact-check show with no run to say it passed.
    { show: { fact_check_council: 1 }, run: null },
  ];
  for (const c of cases) {
    const { db, sql } = database();
    seed(db, { ...c, episode: { scheduled_for: FUTURE } });
    const ep = await upload(sql);
    assert.equal(ep.status, "draft", JSON.stringify(c));
    assert.equal(ep.published_at, null);
  }
});

test("a show left on a slot that already has its episode moves to the next open slot", async () => {
  const { db, sql } = database();
  // Booked and Cooked, Dec 23: weekdays at 22:00 New York, left on Tue's slot
  // (03:00Z Wed) after Tue's and Wed's episodes were both already made.
  db.prepare(`insert into shows (id, title, cadence, schedule_time, timezone, next_run_at)
    values (?, 'Booked and Cooked', 'weekdays', '22:00', 'America/New_York', '2026-12-23T03:00:00.000Z')`).run(SHOW);
  db.prepare("insert into runs (id, show_id, status, scheduled_for) values ('r1', ?, 'done', '2026-12-23T03:00:00.000Z')").run(SHOW);
  db.prepare("insert into runs (id, show_id, status, scheduled_for) values ('r2', ?, 'skipped', '2026-12-24T03:00:00.000Z')").run(SHOW);
  // Another show whose slot run is still in progress is left alone.
  db.prepare(`insert into shows (id, title, cadence, schedule_time, timezone, next_run_at)
    values ('other', 'Other', 'daily', '09:00', 'America/New_York', '2026-12-24T14:00:00.000Z')`).run();
  db.prepare("insert into runs (id, show_id, status, scheduled_for) values ('r3', 'other', 'running', '2026-12-24T14:00:00.000Z')").run();

  const { skipFinishedSlots } = await import("../lib/finished-slots.ts");
  assert.equal(await skipFinishedSlots(sql), 2);
  const rows = await sql`select id, next_run_at from shows order by id`;
  assert.deepEqual(rows, [
    { id: SHOW, next_run_at: "2026-12-25T03:00:00.000Z" },
    { id: "other", next_run_at: "2026-12-24T14:00:00.000Z" },
  ]);
  // Nothing left to move the second time.
  assert.equal(await skipFinishedSlots(sql), 0);
});

test("the hourly dispatch moves stuck shows before it picks what to make", () => {
  const src = readFileSync("app/api/cron/dispatch/route.ts", "utf8");
  const skip = src.indexOf("await skipFinishedSlots(sql)");
  const pick = src.indexOf("const upcoming =");
  assert.ok(skip > 0 && skip < pick);
});
