// Make-ahead scheduling: evergreen shows are made overnight before they air,
// news, sports and current-events shows close to air, and every scheduled
// episode is released exactly at its slot. Also the show editor's merge when
// a show was saved somewhere else after the editor opened it.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const timeless = "## Format\nTalk show\n\nWhat time period? Timeless";

test("news, sports and current-events shows are made fresh; the rest ahead", async () => {
  const { needsFreshEpisodes } = await import("../lib/show-kind.ts");
  assert.equal(needsFreshEpisodes({ title: "District Daily Dose", genres: ["news"], style_guide: "" }), true);
  assert.equal(needsFreshEpisodes({ title: "Game Night", genres: ["sports"], style_guide: "" }), true);
  assert.equal(needsFreshEpisodes({ title: "Booked and Cooked", genres: ["true-crime"], style_guide: timeless }), false);
  assert.equal(needsFreshEpisodes({ title: "Rarely Make History", genres: ["history"], style_guide: timeless }), false);
});

test("a fresh show starts in the two hours before air, never earlier", async () => {
  const { shouldStartEpisode } = await import("../lib/make-ahead.ts");
  const show = { id: "ddd", title: "Daily", genres: ["news"], style_guide: "", next_run_at: "2026-12-15T13:00:00.000Z" };
  assert.equal(shouldStartEpisode(show, new Date("2026-12-15T10:05:00Z")), false); // 2h55m out
  assert.equal(shouldStartEpisode(show, new Date("2026-12-15T11:05:00Z")), true); // 1h55m out
  assert.equal(shouldStartEpisode(show, new Date("2026-12-15T12:05:00Z")), true);
});

test("a make-ahead show starts at its own quiet hour, or 6 hours out at the latest", async () => {
  const { shouldStartEpisode, quietHourFor, QUIET_HOURS, AHEAD_MAX_HOURS } = await import("../lib/make-ahead.ts");
  const id = "booked-and-cooked";
  const hour = quietHourFor(id);
  assert.ok(QUIET_HOURS.includes(hour));
  assert.equal(quietHourFor(id), hour, "same show, same hour");
  // Slot on Dec 16 at 23:00 UTC (6 PM New York). Find the quiet hour on Dec 15 (New York).
  const show = { id, title: "Booked and Cooked", genres: ["true-crime"], style_guide: timeless, next_run_at: "2026-12-16T23:00:00.000Z" };
  let started = 0;
  for (let h = 0; h < 72; h++) {
    const now = new Date(Date.UTC(2026, 11, 14, 0, 5) + h * 3_600_000);
    if (Date.parse(show.next_run_at) - now.getTime() <= 0) break;
    if (shouldStartEpisode(show, now)) {
      started++;
      const nyHour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", hour: "2-digit" }).format(now)) % 24;
      if (started === 1) {
        assert.equal(nyHour, hour, "first start is at the quiet hour");
        assert.ok(Date.parse(show.next_run_at) - now.getTime() <= AHEAD_MAX_HOURS * 3_600_000);
      }
    }
  }
  assert.ok(started >= 1);
  // Too far out: never. Inside 6 hours: always, whatever the hour.
  assert.equal(shouldStartEpisode({ ...show, next_run_at: "2026-12-20T23:00:00.000Z" }, new Date("2026-12-15T06:05:00Z")), false);
  assert.equal(shouldStartEpisode(show, new Date("2026-12-16T18:05:00Z")), true);
});

test("a scheduled episode waits until its slot, then comes out stamped with the slot time", async () => {
  const { useDriver, sql } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { PUBLISH_DUE_SQL } = await import("../lib/publish-due.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into shows (id, title) values ('show-1', 'Booked and Cooked')`;
  const past = new Date(Date.now() - 60_000).toISOString();
  const future = new Date(Date.now() + 3_600_000).toISOString();
  await sql`insert into episodes (id, show_id, title, status, scheduled_for) values ('due', 'show-1', 'Due', 'scheduled', ${past})`;
  await sql`insert into episodes (id, show_id, title, status, scheduled_for) values ('later', 'show-1', 'Later', 'scheduled', ${future})`;
  const earlier = new Date(Date.now() - 120_000).toISOString();
  await sql`insert into episodes (id, show_id, title, status, scheduled_for) values ('draft', 'show-1', 'Draft', 'draft', ${earlier})`;
  const released = await sql.query(PUBLISH_DUE_SQL);
  assert.deepEqual(released.map((r) => r.id), ["due"]);
  const rows = await sql`select id, status, published_at from episodes order by id`;
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(byId.due.status, "published");
  assert.equal(byId.due.published_at, past);
  assert.equal(byId.later.status, "scheduled");
  assert.equal(byId.draft.status, "draft");
});

test("the worker releases due episodes every minute", () => {
  const worker = readFileSync("worker.ts", "utf8");
  assert.match(worker, /event\.cron === "\* \* \* \* \*"/);
  assert.match(worker, /PUBLISH_DUE_SQL/);
  assert.match(readFileSync("wrangler.jsonc", "utf8"), /"\* \* \* \* \*"/);
});

test("editor merge keeps both saves when they touch different things", async () => {
  const { mergeSpecs } = await import("../lib/spec-merge.ts");
  const { emptyShowSpec } = await import("../lib/show-spec.ts");
  const base = { ...emptyShowSpec(), title: "Show", body: "Brief", schedule_time: "08:00" };
  const mine = { ...base, schedule_time: "09:00", body: "Brief  " }; // only whitespace on the brief
  const theirs = { ...base, title: "Show, renamed" };
  const { merged, clashes, taken } = mergeSpecs(base, mine, theirs);
  assert.deepEqual(clashes, []);
  assert.deepEqual(taken, ["title"]);
  assert.equal(merged.title, "Show, renamed");
  assert.equal(merged.schedule_time, "09:00");
});

test("editor merge: the person's own earlier save is not a clash", async () => {
  const { mergeSpecs } = await import("../lib/spec-merge.ts");
  const { emptyShowSpec } = await import("../lib/show-spec.ts");
  const base = { ...emptyShowSpec(), title: "Show", target_minutes: 10 };
  const mine = { ...base, target_minutes: 20 };
  const { clashes } = mergeSpecs(base, mine, { ...mine });
  assert.deepEqual(clashes, []);
});

test("editor merge reports a real clash in plain words", async () => {
  const { mergeSpecs, clashLabels } = await import("../lib/spec-merge.ts");
  const { emptyShowSpec } = await import("../lib/show-spec.ts");
  const base = { ...emptyShowSpec(), body: "Brief" };
  const { clashes } = mergeSpecs(base, { ...base, body: "Mine" }, { ...base, body: "Theirs" });
  assert.deepEqual(clashes, ["body"]);
  assert.deepEqual(clashLabels(clashes), ["the show brief"]);
});
