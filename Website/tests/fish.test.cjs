const { test } = require("node:test");
const assert = require("node:assert/strict");

test("mapFishModel turns a Fish library entry into a picker voice", async () => {
  const { mapFishModel } = await import("../lib/fish.ts");
  assert.deepEqual(
    mapFishModel({
      _id: "8afa9a38f85e4c09a4d691735475e123",
      type: "tts",
      title: "Radio Host",
      tags: ["male", "narration"],
      languages: ["en-US"],
      visibility: "public",
      state: "trained",
    }),
    { id: "fish:8afa9a38f85e4c09a4d691735475e123", label: "Radio Host", source: "fish", free: false, gender: "man", accent: "English" },
  );
  // No gender tag: defaults to woman; unknown language keeps its code.
  const v = mapFishModel({ _id: "abc", title: "Narrator", languages: ["xx"] });
  assert.equal(v.gender, "woman");
  assert.equal(v.accent, "XX");
  assert.equal(v.label, "Narrator");
});

test("mapFishModel leaves out voices that cannot speak", async () => {
  const { mapFishModel } = await import("../lib/fish.ts");
  assert.equal(mapFishModel({ _id: "a", type: "svc" }), null);
  assert.equal(mapFishModel({ _id: "a", state: "training" }), null);
  assert.equal(mapFishModel({ _id: "a", state: "failed" }), null);
  assert.equal(mapFishModel({ _id: "a", visibility: "private" }), null);
  assert.equal(mapFishModel({ title: "no id" }), null);
  assert.equal(mapFishModel({}), null);
});
