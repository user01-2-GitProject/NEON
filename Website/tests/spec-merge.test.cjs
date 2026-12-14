// The show editor's merge when a show was saved somewhere else after the
// editor opened it (the 412 from PUT /api/shows/[id]/spec). There is no lock:
// the editor keeps both people's changes and asks only on a real clash.
const { test } = require("node:test");
const assert = require("node:assert/strict");

test("editor merge: a stale fingerprint with nothing changed elsewhere saves as is", async () => {
  const { mergeSpecs } = await import("../lib/spec-merge.ts");
  const { emptyShowSpec } = await import("../lib/show-spec.ts");
  const base = { ...emptyShowSpec(), title: "Show", body: "Brief", genres: ["history"] };
  const mine = { ...base, body: "A new brief" };
  const { merged, clashes, taken } = mergeSpecs(base, mine, { ...base });
  assert.deepEqual(clashes, []);
  assert.deepEqual(taken, []);
  assert.deepEqual(merged, mine);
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
