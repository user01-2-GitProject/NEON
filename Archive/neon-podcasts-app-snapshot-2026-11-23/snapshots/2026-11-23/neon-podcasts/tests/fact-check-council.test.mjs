import assert from "node:assert/strict";
import test from "node:test";
import { parseNotes } from "../scripts/fact-check-council.mjs";

test("parses fenced notes and removes duplicates", () => {
  const parsed = parseNotes('```json\n{"notes":[{"kind":"error","message":"Wrong date"},{"kind":"error","message":"Wrong date"}]}\n```', "codex");
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].model, "codex");
});

test("rejects malformed notes and caps output at eight", () => {
  assert.deepEqual(parseNotes("not json", "muse"), []);
  const notes = Array.from({ length: 10 }, (_, i) => ({ kind: "error", message: `Issue ${i}` }));
  assert.equal(parseNotes(JSON.stringify({ notes }), "muse").length, 8);
});
