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
const WAV = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVEfmt "), Buffer.alloc(32, 1)]);
const noContainer = async () => null;

function strip(buf) {
  return Buffer.from(plug.mp3.stripMp3Metadata(buf));
}

test("an episode plays plug-1, then the episode, then plug-2, marked as plugged", async () => {
  const b = bucket({
    "plug-1/open.mp3": { bytes: OPEN, uploaded: "2026-12-17T00:00:00Z" },
    "plug-2/close.mp3": { bytes: CLOSE, uploaded: "2026-12-17T00:00:00Z" },
  });
  const out = await plug.withPlugAudio(EP, "audio/mpeg", b, noContainer);
  assert.equal(out.contentType, "audio/mpeg");
  assert.deepEqual(strip(out.audio), Buffer.concat([OPEN, EP, CLOSE]));
  assert.equal(plug.hasPlugMark(out.audio), true);
  assert.equal(plug.hasPlugMark(EP), false);
});

test("any audio type works: the container gets plug, episode and plug in order", async () => {
  const b = bucket({
    "plug-1/open.wav": { bytes: WAV, uploaded: "2026-12-17T00:00:00Z" },
    "plug-2/close.mp3": { bytes: CLOSE, uploaded: "2026-12-17T00:00:00Z" },
  });
  let seen;
  const joiner = async (parts) => { seen = parts.map((p) => p.type); return mp3(0x55, 4); };
  const out = await plug.withPlugAudio(WAV, "audio/wav", b, joiner);
  assert.deepEqual(seen, ["audio/wav", "audio/wav", "audio/mpeg"]);
  assert.equal(out.contentType, "audio/mpeg");
  assert.deepEqual(strip(out.audio), mp3(0x55, 4));
});

test("without the container, mp3 pieces are still joined and other types are left out", async () => {
  const b = bucket({
    "plug-1/open.wav": { bytes: WAV, uploaded: "2026-12-17T00:00:00Z" },
    "plug-2/close.mp3": { bytes: CLOSE, uploaded: "2026-12-17T00:00:00Z" },
  });
  const out = await plug.withPlugAudio(EP, "audio/mpeg", b, noContainer);
  assert.deepEqual(strip(out.audio), Buffer.concat([EP, CLOSE]));
  const wavEp = await plug.withPlugAudio(WAV, "audio/wav", b, noContainer);
  assert.equal(wavEp.audio, WAV);
});

test("the newest audio file in a folder wins, and non-audio files are skipped", async () => {
  const newer = mp3(0x44, 2);
  const b = bucket({
    "plug-1/old.mp3": { bytes: OPEN, uploaded: "2026-12-01T00:00:00Z" },
    "plug-1/new.mp3": { bytes: newer, uploaded: "2026-12-10T00:00:00Z" },
    "plug-1/notes.txt": { bytes: Buffer.from("hello"), uploaded: "2026-12-20T00:00:00Z" },
  });
  const { open, close } = await plug.loadPlugs(b);
  assert.deepEqual(Buffer.from(open.bytes), newer);
  assert.equal(open.type, "audio/mpeg");
  assert.equal(close, null);
});

test("empty folders, no bucket, a broken bucket, or an already plugged file stay as they are", async () => {
  assert.equal((await plug.withPlugAudio(EP, "audio/mpeg", bucket({}), noContainer)).audio, EP);
  assert.equal((await plug.withPlugAudio(EP, "audio/mpeg", undefined, noContainer)).audio, EP);
  const broken = { list: async () => { throw new Error("R2 down"); }, get: async () => null };
  assert.equal((await plug.withPlugAudio(EP, "audio/mpeg", broken, noContainer)).audio, EP);
  const b = bucket({ "plug-1/a.mp3": { bytes: OPEN, uploaded: "x" }, "plug-2/b.mp3": { bytes: CLOSE, uploaded: "x" } });
  const once = (await plug.withPlugAudio(EP, "audio/mpeg", b, noContainer)).audio;
  assert.equal((await plug.withPlugAudio(once, "audio/mpeg", b, noContainer)).audio, once);
  assert.equal(plug.hasPlugMark(plug.markPlugged(strip(once))), true);
});

test("every way an episode gets audio adds the plug, and the writer leaves it out", () => {
  for (const file of ["lib/generate.ts", "app/api/episodes/[id]/audio/route.ts"]) {
    assert.match(readFileSync(file, "utf8"), /withPlugAudio\(/, file);
  }
  // Recordings made in pieces get it when the pieces are joined.
  for (const file of ["lib/generate-episode-audio.ts", "lib/narrate-episode.ts"]) {
    assert.match(readFileSync(file, "utf8"), /joinPieces\(/, file);
  }
  assert.match(readFileSync("lib/episode-pieces.ts", "utf8"), /loadPlugs\(\)/);
  assert.match(readFileSync("app/api/episodes/[id]/splice/route.ts", "utf8"), /hasPlugMark\(/);
  assert.match(readFileSync("containers/audio/server.mjs", "utf8"), /req\.url === "\/join"/);
  assert.ok(readFileSync("lib/claude.ts", "utf8").includes(plug.PLUG_WRITER_RULE.slice(2, 60)));
});
