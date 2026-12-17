const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const plug = require("./helpers/neon-plug.cjs");

// N MPEG-1 Layer III frames (128 kbps, 44.1 kHz = 417 bytes) filled with `fill`.
function mp3(fill, frames = 3) {
  const frame = Buffer.alloc(417, fill);
  frame[0] = 0xff; frame[1] = 0xfb; frame[2] = 0x90; frame[3] = 0x00;
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}

function bucket(files) {
  return {
    async list({ prefix }) {
      return { objects: Object.keys(files).filter((k) => k.startsWith(prefix)).map((key) => ({ key, uploaded: files[key].uploaded, size: files[key].bytes.length })) };
    },
    async get(key) {
      const f = files[key];
      return f ? { arrayBuffer: async () => new Uint8Array(f.bytes).buffer } : null;
    },
  };
}

const OPEN = mp3(0x11, 2);
const CLOSE = mp3(0x22, 2);
const EP = mp3(0x33, 5);

test("an episode plays plug-1, then the episode, then plug-2", async () => {
  const b = bucket({
    "plug-1/open.mp3": { bytes: OPEN, uploaded: "2026-12-17T00:00:00Z" },
    "plug-2/close.mp3": { bytes: CLOSE, uploaded: "2026-12-17T00:00:00Z" },
  });
  const out = await plug.withPlugAudio(EP, "audio/mpeg", b);
  assert.deepEqual(out, Buffer.concat([OPEN, EP, CLOSE]));
});

test("the newest file in a folder wins, and non-mp3 files are skipped", async () => {
  const newer = mp3(0x44, 2);
  const b = bucket({
    "plug-1/old.mp3": { bytes: OPEN, uploaded: "2026-12-01T00:00:00Z" },
    "plug-1/new.mp3": { bytes: newer, uploaded: "2026-12-10T00:00:00Z" },
    "plug-1/notes.txt": { bytes: Buffer.from("hello"), uploaded: "2026-12-20T00:00:00Z" },
  });
  const { open, close } = await plug.loadPlugs(b);
  assert.deepEqual(Buffer.from(open), newer);
  assert.equal(close, null);
});

test("empty folders, no bucket, or a non-mp3 episode leave the audio as it is", async () => {
  assert.equal(await plug.withPlugAudio(EP, "audio/mpeg", bucket({})), EP);
  assert.equal(await plug.withPlugAudio(EP, "audio/mpeg"), EP);
  const b = bucket({ "plug-1/a.mp3": { bytes: OPEN, uploaded: "2026-12-17T00:00:00Z" } });
  const wav = Buffer.from("RIFF0000WAVEfmt ");
  assert.equal(await plug.withPlugAudio(wav, "audio/wav", b), wav);
});

test("an episode is never plugged twice, and a broken bucket never loses the episode", async () => {
  const b = bucket({ "plug-1/a.mp3": { bytes: OPEN, uploaded: "x" }, "plug-2/b.mp3": { bytes: CLOSE, uploaded: "x" } });
  const once = await plug.withPlugAudio(EP, "audio/mpeg", b);
  assert.equal(await plug.withPlugAudio(once, "audio/mpeg", b), once);
  assert.equal(plug.startsWithPlug(once, OPEN), true);
  assert.equal(plug.startsWithPlug(EP, OPEN), false);
  const broken = { list: async () => { throw new Error("R2 down"); }, get: async () => null };
  assert.equal(await plug.withPlugAudio(EP, "audio/mpeg", broken), EP);
});

test("every way an episode gets audio adds the plug, and the writer leaves it out", () => {
  for (const file of ["lib/generate.ts", "lib/generate-episode-audio.ts", "lib/narrate-episode.ts", "app/api/episodes/[id]/audio/route.ts"]) {
    assert.match(readFileSync(file, "utf8"), /withPlugAudio\(/, file);
  }
  assert.match(readFileSync("app/api/episodes/[id]/splice/route.ts", "utf8"), /startsWithPlug\(/);
  assert.ok(readFileSync("lib/claude.ts", "utf8").includes(plug.PLUG_WRITER_RULE.slice(2, 60)));
});
