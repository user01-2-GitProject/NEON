// The voices NEON's own machines read: the website's list and the machines' list
// (Tools/voice-machine/voices.txt) have to name the same ones.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const v = require("../lib/voices.ts");

const list = readFileSync(join(__dirname, "../../Tools/voice-machine/voices.txt"), "utf8").split("\n").filter((l) => l && !l.startsWith("#"));
const made = list.filter((l) => !l.startsWith("commit ")).map((l) => l.split(" "));

test("the website and the machines have the same voices", () => {
  assert.deepEqual(made.map(([name]) => name).sort(), v.POCKET_VOICES.map((x) => v.voiceName(x.id)).sort());
  assert.match(list[0], /^commit [0-9a-f]{40}$/);
  assert.equal(new Set(made.map(([, file]) => file)).size, made.length, "no recording twice");
  assert.ok(made.length <= 500, "a machine may name 500 voices (voicesIn in lib/machine-jobs.ts)");
});

test("nothing that is for non-commercial use only, or of unknown origin", () => {
  for (const [name, file] of made) assert.match(file, /^(vctk|voice-donations|voice-zero|alba-mackenna)\/[\w.()'-]+\.wav$/, name);
});

test("every one has its own name in lists and a free voice that stands in", () => {
  const labels = v.VOICE_CATALOG.map((x) => x.label);
  assert.equal(new Set(labels).size, labels.length);
  for (const x of v.POCKET_VOICES) {
    assert.ok(x.label && x.free && v.voiceSource(x.id) === "pocket", x.id);
    assert.ok(v.EDGE_VOICES.some((e) => e.id === x.standIn) && x.standIn !== "edge:en-GB-RyanNeural", x.id);
  }
});

// jimmy, Jan 1: "we dont need any foreign language ones if there are those. just english for now"
test("only English recordings, and the voices that stay keep their numbers", () => {
  const names = new Map(made);
  for (const gone of ["volunteer-004", "volunteer-074", "volunteer-155", "volunteer-219"]) assert.ok(!names.has(gone), gone);
  assert.ok(![...names.values()].some((file) => /spanish|malay/i.test(file)));
  assert.equal(names.get("volunteer-005"), "voice-donations/sujan_daikoawaj_enhanced.wav");
  assert.equal(made.length, 206);
});
