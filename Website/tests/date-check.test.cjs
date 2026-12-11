const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = () => import("../lib/date-check.ts");

// Saturday, December 5, 2026
const air = async () => (await load()).airDateIn("America/New_York", new Date("2026-12-05T17:00:00Z"));

test("air date is the show's local day", async () => {
  const { airDateIn } = await load();
  assert.equal((await air()).label, "Saturday, December 5, 2026");
  // 2am UTC Dec 6 is still Dec 5 in New York
  assert.equal(airDateIn("America/New_York", new Date("2026-12-06T02:00:00Z")).day, 5);
});

test("flags the wrong weekday, date and year", async () => {
  const { checkDates } = await load();
  const notes = checkDates("Happy Monday everyone! Today is December 4th, here in 2025.", await air());
  assert.equal(notes.length, 3);
  assert.ok(notes.every((n) => n.kind === "wrong"));
  assert.match(notes[0].message, /Monday.*Saturday, December 5, 2026/);
});

test("flags a weekday that doesn't match its date", async () => {
  const { checkDates } = await load();
  const notes = checkDates("The vote is on Friday, December 9.", await air());
  assert.equal(notes.length, 1);
  assert.match(notes[0].message, /December 9, 2026 is a Wednesday, not a Friday/);
});

test("a script that knows what day it is passes", async () => {
  const { checkDates } = await load();
  assert.deepEqual(checkDates("Happy Saturday! Today is Saturday, December 5th, here in 2026. Monday we'll be back.", await air()), []);
});

test("an accurate historical calendar date still fails if the script presents it as today", async () => {
  const { airDateIn, checkDates } = await load();
  const air = airDateIn("UTC", new Date("2026-11-02T12:00:00Z"));
  assert.ok(checkDates("Today: Tuesday, November 3rd, 2026.", air).length > 0);
  assert.deepEqual(checkDates("The event is Tuesday, November 3rd, 2026.", air), []);
  assert.deepEqual(checkDates("Today: Monday, November 2nd, 2026.", air), []);
});
