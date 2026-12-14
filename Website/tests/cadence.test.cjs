const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const norm = (s) => s.replace(/\s+/g, " ").trim();

test("nextSlotAfter advances each cadence like the old Postgres interval math", async () => {
  const { nextSlotAfter } = await import("../lib/cadence.ts");
  const show = (cadence, extra = {}) => ({ cadence, schedule_time: "09:00", timezone: "America/Detroit", air_days: null, ...extra });
  // Wed 2026-11-25 09:00 Detroit = 14:00Z.
  const wed = "2026-11-25T14:00:00.000Z";
  assert.equal(nextSlotAfter(show("daily"), wed).toISOString(), "2026-11-26T14:00:00.000Z");
  assert.equal(nextSlotAfter(show("twice_daily"), wed).toISOString(), "2026-11-26T02:00:00.000Z");
  assert.equal(nextSlotAfter(show("weekly"), wed).toISOString(), "2026-12-02T14:00:00.000Z");
  assert.equal(nextSlotAfter(show("twice_weekly"), wed).toISOString(), "2026-11-26T14:00:00.000Z");
  // Fri -> Mon for weekdays.
  assert.equal(nextSlotAfter(show("weekdays"), "2026-11-27T14:00:00.000Z").toISOString(), "2026-11-30T14:00:00.000Z");
  assert.equal(nextSlotAfter(show("days", { air_days: [1, 3] }), wed).toISOString(), "2026-11-30T14:00:00.000Z");
  assert.equal(nextSlotAfter(show("manual"), wed), null);
  // Across the DST change (Nov 1 2026): weekly keeps the wall-clock time.
  assert.equal(nextSlotAfter(show("weekly"), "2026-10-28T13:00:00.000Z").toISOString(), "2026-11-04T14:00:00.000Z");
});

test("firstSlot: daily picks today if still ahead, else tomorrow", async () => {
  const { firstSlot } = await import("../lib/cadence.ts");
  // 2026-11-25 is a Wednesday. Detroit is UTC-5 in November.
  const now = new Date("2026-11-25T13:00:00Z"); // 08:00 Detroit
  assert.equal(firstSlot("daily", "09:00", "America/Detroit", now).toISOString(), "2026-11-25T14:00:00.000Z");
  assert.equal(firstSlot("daily", "07:00", "America/Detroit", now).toISOString(), "2026-11-26T12:00:00.000Z");
  assert.equal(firstSlot("manual", "09:00", "America/Detroit", now), null);
  assert.equal(firstSlot("daily", "9am", "America/Detroit", now), null);
  assert.equal(firstSlot("daily", "09:00", "Mars/Base", now), null);
});

test("firstSlot: twice a day uses time and time + 12h", async () => {
  const { firstSlot } = await import("../lib/cadence.ts");
  const noonDetroit = new Date("2026-11-25T17:00:00Z");
  // 07:00 and 19:00: at noon the next is 19:00 today.
  assert.equal(firstSlot("twice_daily", "07:00", "America/Detroit", noonDetroit).toISOString(), "2026-11-26T00:00:00.000Z");
  // 19:00 entered: still pairs with 07:00, so at 08:00 the next is 19:00.
  const eight = new Date("2026-11-25T13:00:00Z");
  assert.equal(firstSlot("twice_daily", "19:00", "America/Detroit", eight).toISOString(), "2026-11-26T00:00:00.000Z");
  const six = new Date("2026-11-25T11:00:00Z");
  assert.equal(firstSlot("twice_daily", "19:00", "America/Detroit", six).toISOString(), "2026-11-25T12:00:00.000Z");
});

test("firstSlot: weekdays skip the weekend, twice a week is Mon & Thu", async () => {
  const { firstSlot } = await import("../lib/cadence.ts");
  const fridayEvening = new Date("2026-11-27T23:00:00Z"); // Fri 18:00 Detroit
  assert.equal(firstSlot("weekdays", "09:00", "America/Detroit", fridayEvening).toISOString(), "2026-11-30T14:00:00.000Z"); // Mon
  const wednesday = new Date("2026-11-25T13:00:00Z");
  assert.equal(firstSlot("twice_weekly", "09:00", "America/Detroit", wednesday).toISOString(), "2026-11-26T14:00:00.000Z"); // Thu
  const thursdayLate = new Date("2026-11-26T20:00:00Z");
  assert.equal(firstSlot("twice_weekly", "09:00", "America/Detroit", thursdayLate).toISOString(), "2026-11-30T14:00:00.000Z"); // Mon
});

test("firstSlot handles DST: wall-clock time stays put across the change", async () => {
  const { firstSlot } = await import("../lib/cadence.ts");
  // US DST starts 2027-03-14. Day before: 09:00 EST = 14:00Z; day of: 09:00 EDT = 13:00Z.
  assert.equal(firstSlot("daily", "09:00", "America/Detroit", new Date("2027-03-13T15:00:00Z")).toISOString(), "2027-03-14T13:00:00.000Z");
});

test("show.md accepts friendly cadence spellings", async () => {
  const { normalizeCadence, CADENCES } = await import("../lib/show-spec.ts");
  assert.equal(normalizeCadence("Twice a day"), "twice_daily");
  assert.equal(normalizeCadence("twice-weekly"), "twice_weekly");
  assert.equal(normalizeCadence("Weekdays"), "weekdays");
  const cadence = await import("../lib/cadence.ts");
  assert.deepEqual(CADENCES, cadence.CADENCES);
});

test("firstSlot: 'days' only lands on picked weekdays", async () => {
  const { firstSlot } = await import("../lib/cadence.ts");
  // Wed 2026-11-25 10:00 Detroit (15:00Z), show airs Tue + Sat at 08:00.
  const now = new Date("2026-11-25T15:00:00Z");
  const slot = firstSlot("days", "08:00", "America/Detroit", now, [2, 6]);
  assert.equal(slot.toISOString(), "2026-11-28T13:00:00.000Z"); // Saturday 08:00 Detroit
  assert.equal(firstSlot("days", "08:00", "America/Detroit", now, []), null);
});

test("show.md round-trips picked days", async () => {
  const s = await import("../lib/show-spec.ts");
  const spec = { ...s.emptyShowSpec(), title: "T", cadence: "days", days: [2, 6] };
  const back = s.parseShowMd(s.toShowMd(spec)).spec;
  assert.deepEqual(back.days, [2, 6]);
  assert.ok(s.validateShowSpec({ ...spec, days: [] }).some((e) => /at least one day/.test(e)));
});

test("restartSlot: a weekly show keeps its weekday when its time changes", async () => {
  const { restartSlot } = await import("../lib/cadence.ts");
  // Monday 2026-12-14, 18:00 New York. The show was airing Mondays at 17:00.
  const now = new Date("2026-12-14T23:00:00Z");
  const previous = { cadence: "weekly", next_run_at: "2026-12-21T22:00:00.000Z", timezone: "America/New_York" };
  // Moved to 05:01: next Monday, not tomorrow (Tuesday).
  assert.equal(restartSlot("weekly", "05:01", "America/New_York", now, null, previous).toISOString(), "2026-12-21T10:01:00.000Z");
  // A show that wasn't weekly before starts fresh, like firstSlot.
  assert.equal(
    restartSlot("weekly", "05:01", "America/New_York", now, null, { ...previous, cadence: "daily" }).toISOString(),
    "2026-12-15T10:01:00.000Z",
  );
  // Other cadences are unchanged.
  assert.equal(restartSlot("daily", "05:01", "America/New_York", now, null, previous).toISOString(), "2026-12-15T10:01:00.000Z");
  assert.equal(restartSlot("manual", "05:01", "America/New_York", now, null, previous), null);
});
