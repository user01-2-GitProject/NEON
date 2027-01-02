const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, statSync } = require("node:fs");

const { slotAt, cueAt, comingUp, correction } = require("../lib/station-clock.ts");
const { TEST_LIST } = require("../lib/station-test-list.ts");
const START = Date.parse("2027-01-05T12:00:00Z");
afterEach(() => { delete process.env.STATION_TEST; });

test("the clock always has exactly one thing on, and says when it changes", () => {
  let last = null;
  for (let ms = START; ms < START + 2 * 3_600_000; ms += 1000) {
    const slot = slotAt(TEST_LIST, ms);
    const into = (ms - Date.parse(slot.started_at)) / 1000;
    assert.ok(into >= 0 && into < slot.seconds, "inside its file");
    assert.ok(Date.parse(slot.until) > ms);
    if (last && (last.src !== slot.src || last.started_at !== slot.started_at)) assert.equal(Date.parse(last.until), ms, "changed when it said it would");
    last = slot;
  }
});

test("something live cuts in, and the station carries on where the clock says", () => {
  const cue = { at: 0, title: "x", by: null, dj: null, kind: "song" };
  const list = { reels: [{ src: "a", seconds: 3600, cues: [cue] }], cutIns: () => [{ src: "live", seconds: 60, cues: [{ ...cue, kind: "live" }], starts_at: START + 600_000 }] };
  assert.equal(slotAt(list, START + 599_000).until, new Date(START + 600_000).toISOString());
  assert.equal(slotAt(list, START + 600_000).src, "live");
  const after = slotAt(list, START + 660_000);
  assert.deepEqual([after.src, after.started_at], ["a", new Date(START).toISOString()], "eleven minutes in, not ten");
});

test("what's on, what's next, and getting back in line", () => {
  const slot = slotAt(TEST_LIST, START);
  for (const cue of slot.cues) assert.equal(cueAt(slot, cue.at + 0.1), cue);
  assert.equal(cueAt(slot, -1), slot.cues[0]);
  const next = comingUp(slot, slotAt(TEST_LIST, Date.parse(slot.until)), START);
  assert.ok(next.every(({ cue, at }) => cue.kind !== "talk" && at > START));
  assert.deepEqual([correction(0.01).rate, correction(0.3).rate, correction(-0.1).rate], [1, 0.97, 1.02]);
  assert.equal(correction(-2).jump, true);
});

test("the station is off everywhere except a test copy", async () => {
  const { stationNow } = require("../lib/station.ts");
  assert.equal((await stationNow()).on, false);
  process.env.STATION_TEST = "1";
  const now = await stationNow(new Date(START));
  assert.equal(now.on, true);
  assert.equal(now.next.started_at <= now.now.until, true);
  const config = require("node:fs").readFileSync("wrangler.jsonc", "utf8");
  assert.equal(config.split('"previews"')[0].includes("STATION_TEST"), false, "never set on the live website");
});

test("the test reels are there and as long as the list says", () => {
  const { STATION_SOUNDS } = require("../lib/station-library.ts");
  assert.ok(STATION_SOUNDS.every((s) => s.kind !== "song" || s.genre), "every song says its genre");
  const pieces = [...TEST_LIST.reels, ...TEST_LIST.cutIns(START, START), ...STATION_SOUNDS];
  for (const { src, seconds } of pieces) {
    const file = `public/embed-files/station-test/${src.split("/").pop()}`;
    assert.ok(existsSync(file), file);
    // 64 kilobits a second.
    assert.ok(Math.abs(statSync(file).size / 8000 - seconds) < 1, file);
  }
});
