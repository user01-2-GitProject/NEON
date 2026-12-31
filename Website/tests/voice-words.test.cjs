const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

let owner = null;
mock.module("../lib/token-owner.ts", { namedExports: { ownerId: async () => owner } });
mock.module("../auth.ts", { namedExports: { auth: async () => null } });
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env: {} }) } });

const { fresh } = require("./helpers/members.cjs");
const v = require("../lib/voices.ts");
const { voiceWords } = require("../lib/voice-words.ts");
const route = require("../app/api/voices/route.ts");
const save = (id, words) => route.PATCH(new Request("https://neon.test", { method: "PATCH", body: JSON.stringify({ id, words }) }));

test("every voice in a list says how it sounds, without saying it twice", () => {
  const label = (id) => v.describedLabel(v.VOICE_CATALOG.find((x) => x.id === id));
  assert.equal(label("edge:en-US-ChristopherNeural"), "American male 3 | deep | serious");
  assert.equal(label("assemblyai:aai-arno"), "American male 19 | older | raspy | fast");
  assert.equal(label("edge:en-IE-ConnorNeural"), "Irish male 1");
  assert.equal(label("pocket:bookworm"), "Bookworm");
  assert.equal(v.describedLabel({ id: "pocket:bookworm", label: "Bookworm", accent: "American", sounds: ["dry"] }), "Bookworm | American | dry");
});

test("a list is narrowed by words that several voices share", () => {
  assert.ok(["American", "British", "deep", "warm"].every((w) => v.voiceWordsIn(v.VOICE_CATALOG).includes(w)));
  const deep = v.VOICE_CATALOG.filter((x) => v.voiceFits(x, ["deep", "American"]));
  assert.ok(deep.length > 3 && deep.every((x) => x.accent === "American" && x.sounds.includes("deep")));
  assert.deepEqual(v.voiceWordsIn([], ["raspy"]), ["raspy"], "a picked word can always be taken off again");
});

test("the owner's own words replace the built-in ones, and only the owner's", async () => {
  const sql = await fresh();
  assert.equal((await save("pocket:bookworm", "American, dry")).status, 403);
  owner = "boss";
  assert.deepEqual((await (await save("pocket:bookworm", " American, dry ,dry")).json()).sounds, ["American", "dry"]);
  await Promise.all([save("edge:en-US-GuyNeural", "loud"), save("kokoro:bm_lewis", "gravel")]);
  assert.deepEqual(await voiceWords(sql), { "pocket:bookworm": ["American", "dry"], "edge:en-US-GuyNeural": ["loud"], "kokoro:bm_lewis": ["gravel"] });
  const { voices } = await (await route.GET(new Request("https://neon.test"))).json();
  assert.deepEqual(voices.find((x) => x.id === "edge:en-US-GuyNeural").sounds, ["loud"]);
  assert.deepEqual((await (await save("edge:en-US-GuyNeural", "")).json()).sounds, ["radio announcer"], "empty: the built-in ones again");
  assert.equal((await voiceWords(sql))["edge:en-US-GuyNeural"], undefined);
  for (const [id, words, status] of [["edge:nobody", "deep", 404], ["pocket:bookworm", "<b>deep", 400], ["pocket:bookworm", "a,b,c,d,e,f,g", 400], ["pocket:bookworm", 5, 400]]) {
    assert.equal((await save(id, words)).status, status);
  }
});
