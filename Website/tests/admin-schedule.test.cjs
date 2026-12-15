// Admin page network schedule (lib/admin-schedule.ts), jimmy 2026-12-15.
const test = require("node:test");
const assert = require("node:assert/strict");
const { weeklyAirings, weekGrid, scheduleSummary, parseGenreTags, airingTime } = require("../lib/admin-schedule.ts");

const NOW = new Date("2026-12-15T22:00:00Z"); // Tue 5 PM Detroit
const show = (o) => ({ id: o.title, timezone: "America/Detroit", is_active: true, air_days: null, next_run_at: null, ...o });

test("weekdays shows land Monday to Friday at their time", () => {
  const a = weeklyAirings(show({ title: "5:01 Diamond Hands", cadence: "weekdays", schedule_time: "05:01" }), NOW);
  assert.deepEqual(a.map((x) => x.day).sort(), [1, 2, 3, 4, 5]);
  assert.ok(a.every((x) => x.hour === 5 && x.minute === 1));
});

test("picked days use the show's air days (Sunday is 0 on the grid)", () => {
  const a = weeklyAirings(show({ title: "Rarely Make History", cadence: "days", schedule_time: "12:00", air_days: [6, 7] }), NOW);
  assert.deepEqual(a.map((x) => x.day).sort(), [0, 6]);
});

test("daily airs 7 times, twice daily 14, manual never", () => {
  assert.equal(weeklyAirings(show({ title: "D", cadence: "daily", schedule_time: "08:00" }), NOW).length, 7);
  assert.equal(weeklyAirings(show({ title: "T", cadence: "twice_daily", schedule_time: "08:00" }), NOW).length, 14);
  assert.equal(weeklyAirings(show({ title: "M", cadence: "manual", schedule_time: "08:00" }), NOW).length, 0);
});

test("paused shows stay on the grid, marked paused", () => {
  const a = weeklyAirings(show({ title: "4 Season Parenting", cadence: "days", schedule_time: "07:00", air_days: [2, 4], is_active: false }), NOW);
  assert.equal(a.length, 2);
  assert.ok(a.every((x) => x.paused));
});

test("weekly keeps the weekday of its next run", () => {
  const a = weeklyAirings(show({ title: "W", cadence: "weekly", schedule_time: "09:00", next_run_at: "2026-12-18T14:00:00.000Z" }), NOW);
  assert.deepEqual(a.map((x) => [x.day, x.hour]), [[5, 9]]);
});

test("other time zones are shown in Detroit time", () => {
  const a = weeklyAirings(show({ title: "UTC", cadence: "daily", schedule_time: "12:00", timezone: "UTC" }), NOW);
  assert.ok(a.every((x) => x.hour === 7));
});

test("the grid has a midnight row and puts airings in their cell", () => {
  const grid = weekGrid([show({ title: "Late", cadence: "daily", schedule_time: "00:30" })], NOW);
  assert.equal(grid.length, 24);
  assert.equal(grid[0][3][0].title, "Late");
  assert.equal(airingTime(0, 0), "12:00 AM");
  assert.equal(airingTime(17, 0), "5:00 PM");
});

test("schedule summary reads like the edit form", () => {
  assert.equal(scheduleSummary(show({ cadence: "weekdays", schedule_time: "05:01" })), "Weekdays (Mon–Fri) · 5:01 AM");
  assert.equal(scheduleSummary(show({ cadence: "days", schedule_time: "22:00", air_days: [6, 7] })), "Sat, Sun · 10:00 PM");
});

test("genre tags must be known, unique and at most three", () => {
  assert.deepEqual(parseGenreTags(["news", "news", "global"]), { value: ["news", "global"] });
  assert.ok("error" in parseGenreTags(["news", "sports", "tech", "history"]));
  assert.ok("error" in parseGenreTags(["cooking"]));
  assert.ok("error" in parseGenreTags("news"));
});
