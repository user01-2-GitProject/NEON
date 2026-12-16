const { test } = require("node:test");
const assert = require("node:assert/strict");

test("catalog has ~25 free Edge voices, unique ids, free ones first", async () => {
  const { EDGE_VOICES, VOICE_CATALOG } = await import("../lib/voices.ts");
  assert.equal(EDGE_VOICES.length, 25);
  const ids = VOICE_CATALOG.map((v) => v.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(VOICE_CATALOG[0].free);
  assert.ok(VOICE_CATALOG.filter((v) => v.source === "openai").every((v) => !v.free));
});

test("voice ids route to the right engine", async () => {
  const { voiceSource, voiceName } = await import("../lib/voices.ts");
  assert.equal(voiceSource("edge:en-GB-RyanNeural"), "edge");
  assert.equal(voiceSource("en-GB-RyanNeural"), "edge");
  assert.equal(voiceSource("kokoro:bm_george"), "kokoro");
  assert.equal(voiceSource("fish:8afa9a38f85e4c09a4d691735475e123"), "fish");
  assert.equal(voiceSource("assemblyai:aai-kyla"), "assemblyai");
  assert.equal(voiceSource("elevenlabs:JBFqnCBsd6RMkjVDRZzb"), "elevenlabs");
  assert.equal(voiceSource("onyx"), "openai");
  assert.equal(voiceSource("my-cloned-jimmy"), null);
  assert.equal(voiceSource(""), null);
  assert.equal(voiceName("edge:en-GB-RyanNeural"), "en-GB-RyanNeural");
  assert.equal(voiceName("kokoro:bm_george"), "bm_george");
  assert.equal(voiceName("fish:8afa9a38f85e4c09a4d691735475e123"), "8afa9a38f85e4c09a4d691735475e123");
  assert.equal(voiceName("assemblyai:aai-kyla"), "aai-kyla");
  assert.equal(voiceName("elevenlabs:JBFqnCBsd6RMkjVDRZzb"), "JBFqnCBsd6RMkjVDRZzb");
  assert.equal(voiceName("onyx"), "onyx");
});

test("voice labels are generic, stable, and unique", async () => {
  const { VOICE_CATALOG, voiceLabel } = await import("../lib/voices.ts");
  const labels = VOICE_CATALOG.map((v) => v.label);
  assert.equal(new Set(labels).size, labels.length);
  assert.ok(labels.every((label) => /^(British|American|Australian|Irish|Canadian|Indian|South African) (male|female) \d+$/.test(label)));
  assert.equal(voiceLabel("edge:en-GB-RyanNeural"), "British male 1");
  assert.equal(voiceLabel("fish:8afa9a38f85e4c09a4d691735475e123"), "Fish Audio voice");
  assert.equal(voiceLabel("unknown-custom-id"), "Custom voice");
});

test("a free voice stays free whatever the app-wide provider is", async () => {
  const { providerFor } = await import("../lib/tts.ts");
  assert.equal(providerFor("edge:en-GB-RyanNeural", "openai"), "edge");
  assert.equal(providerFor("kokoro:bm_george", "openai"), "local");
  assert.equal(providerFor("fish:8afa9a38f85e4c09a4d691735475e123", "openai"), "fish");
  assert.equal(providerFor("fish:8afa9a38f85e4c09a4d691735475e123", "edge"), "fish");
  assert.equal(providerFor("assemblyai:aai-kyla", "openai"), "assemblyai");
  assert.equal(providerFor("elevenlabs:JBFqnCBsd6RMkjVDRZzb", "edge"), "elevenlabs");
  assert.equal(providerFor("onyx", "openai"), "openai");
  assert.equal(providerFor("onyx", "edge"), "openai");
  assert.equal(providerFor(null, "edge"), "edge");
  assert.equal(providerFor("my-cloned-jimmy", "local"), "local");
});

test("every one-tap host uses a real free catalog voice; Sterling is first and British", async () => {
  const { HOST_PRESETS, VOICE_CATALOG } = await import("../lib/voices.ts");
  assert.equal(HOST_PRESETS[0].id, "sterling");
  assert.match(HOST_PRESETS[0].voice, /en-GB/);
  for (const h of HOST_PRESETS) {
    const v = VOICE_CATALOG.find((c) => c.id === h.voice);
    assert.ok(v, `${h.name} voice ${h.voice} is in the catalog`);
    assert.ok(v.free, `${h.name} uses a free voice`);
    assert.match(h.label, /^(British|American|Australian|Irish|Canadian|Indian|South African) (male|female) \d+$/);
    assert.doesNotMatch(h.label, /Sterling|Charles|Ryan|Alloy|Onyx/);
    assert.equal(h.name, "");
  }
});

test("wizard host: one-tap pick, custom name, preview voice, and format fallback", async () => {
  const { wizardHost, composeWizardBody, EMPTY_WIZARD } = await import("../lib/wizard-steps.ts");
  const base = { ...EMPTY_WIZARD, title: "T", format: "news", answers: {} };
  // A preset supplies voice/persona; the name is always user-entered.
  // A one-host show with no name typed is an unnamed narrator (Dec 15).
  assert.equal(wizardHost(base, 1).name, "Narrator");
  // One tap.
  const ellen = { ...base, answers: { host1_preset: "ellen", host1_name: "Avery" } };
  assert.equal(wizardHost(ellen, 1).name, "Avery");
  assert.match(composeWizardBody(ellen), /## Host 1\nThe host is a warm/);
  // Build my own.
  const own = { ...base, answers: { host1_preset: "custom", host1_name: "Maya" } };
  assert.equal(wizardHost(own, 1).name, "Maya");
  assert.doesNotMatch(composeWizardBody(own), /## Host 1\n\n/);
  // The preview screen's voice pick wins.
  const picked = { ...base, answers: { host1_preset: "sterling", host1_voice: "onyx" } };
  assert.deepEqual(wizardHost(picked, 1), { name: "Narrator", voice: "onyx" });
  // Second host.
  const two = { ...base, host_count: 2, answers: { host2_preset: "maeve", host2_name: "Sam" } };
  assert.equal(wizardHost(two, 2).name, "Sam");
  assert.equal(wizardHost({ ...base, host_count: 2 }, 2).name, "");
});

test("voice plans: paid voices need Lights or Glow except personal provider keys", () => {
  const { voicePlanNeeded, planCovers } = require("../lib/voices.ts");
  assert.equal(voicePlanNeeded("edge:en-US-AndrewNeural"), "free");
  assert.equal(voicePlanNeeded("alloy"), "glow");
  assert.equal(voicePlanNeeded("assemblyai:aai-irwin"), "glow");
  assert.equal(voicePlanNeeded("fish:sample"), "glow");
  assert.equal(voicePlanNeeded("fish:sample", { fish: true }), "free");
  assert.equal(voicePlanNeeded("alloy", { fish: true }), "glow");
  assert.equal(voicePlanNeeded("elevenlabs:JBFqnCBsd6RMkjVDRZzb"), "glow");
  assert.equal(planCovers("free", "lights"), false);
  assert.equal(planCovers("lights", "lights"), true);
  assert.equal(planCovers("lights", "glow"), false);
  assert.equal(planCovers("glow", "glow"), true);
});

test("plan tiers: free voices free, Lights list needs Lights, other paid voices need Glow", async () => {
  const { voicePlanNeeded, planCovers, DEFAULT_LIGHTS_VOICES, VOICE_CATALOG, lightsVoicesFrom } = await import("../lib/voices.ts");
  assert.equal(voicePlanNeeded("edge:en-GB-RyanNeural"), "free");
  assert.equal(voicePlanNeeded("onyx"), "lights");
  assert.equal(voicePlanNeeded("openai:onyx"), "lights");
  assert.equal(voicePlanNeeded("assemblyai:aai-kyla"), "lights");
  assert.equal(voicePlanNeeded("assemblyai:aai-arno"), "glow");
  assert.equal(voicePlanNeeded("elevenlabs:JBFqnCBsd6RMkjVDRZzb"), "glow");
  // A personal key makes its own provider's voices free for that user.
  assert.equal(voicePlanNeeded("elevenlabs:JBFqnCBsd6RMkjVDRZzb", { elevenlabs: true }), "free");
  // The owner's saved list replaces the default.
  assert.equal(voicePlanNeeded("assemblyai:aai-arno", {}, ["assemblyai:aai-arno"]), "lights");
  assert.equal(voicePlanNeeded("onyx", {}, ["assemblyai:aai-arno"]), "glow");
  assert.deepEqual(lightsVoicesFrom(null), DEFAULT_LIGHTS_VOICES);
  assert.deepEqual(lightsVoicesFrom("not json"), DEFAULT_LIGHTS_VOICES);
  assert.deepEqual(lightsVoicesFrom('["nova"]'), ["nova"]);
  assert.ok(planCovers("glow", "lights") && planCovers("lights", "lights") && !planCovers("free", "lights"));
  // Default Lights list: every voice is a real catalog voice, half men, half women.
  const picked = DEFAULT_LIGHTS_VOICES.map((id) => VOICE_CATALOG.find((v) => v.id === id));
  assert.ok(picked.every(Boolean));
  assert.equal(picked.filter((v) => v.gender === "man").length, picked.filter((v) => v.gender === "woman").length);
});

test("every catalog voice is tagged man or woman", async () => {
  const { VOICE_CATALOG } = await import("../lib/voices.ts");
  assert.ok(VOICE_CATALOG.every((v) => v.gender === "man" || v.gender === "woman"));
});

test("reserved voices only read for their own show", async () => {
  const { voiceAllowedForShow, reservedFor, VOICE_CATALOG } = await import("../lib/voices.ts");
  const show = "e53d2f70-7613-4b0c-bbf9-c119381c6d4b";
  assert.ok(reservedFor("assemblyai:aai-hipolito"));
  assert.ok(voiceAllowedForShow("assemblyai:aai-hipolito", show));
  assert.ok(!voiceAllowedForShow("assemblyai:aai-hipolito", "some-other-show"));
  assert.ok(!voiceAllowedForShow("ASSEMBLYAI:aai-hipolito", null));
  assert.ok(voiceAllowedForShow("assemblyai:aai-kyla", "some-other-show"));
  assert.ok(!VOICE_CATALOG.some((v) => reservedFor(v.id)));
});
