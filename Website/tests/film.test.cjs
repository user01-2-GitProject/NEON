// The home page intro is decoded from its mp4 by lib/film.ts, which reads the file itself.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const bytes = readFileSync(join(__dirname, "../public/brand/ascent/intro.mp4"));
const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

test("the intro is read whole: every frame, in groups short enough to decode as someone scrolls", async () => {
  const { readMovie } = await import("../lib/film.ts");
  const movie = readMovie(file);
  assert.match(movie.codec, /^avc1\.[0-9a-f]{6}$/);
  assert.deepEqual([movie.width, movie.height, movie.packets.length], [910, 512, 1185]);
  assert.equal(movie.duration, 39.5);
  // Each packet is a run of H.264 units that fills it exactly: the offsets are right.
  const view = new DataView(file);
  for (const { offset, size } of movie.packets) {
    let at = offset;
    while (at < offset + size) at += 4 + view.getUint32(at);
    assert.equal(at, offset + size);
  }
  // Shown 30 a second with none missing.
  movie.packets.map((packet) => packet.time).sort((a, b) => a - b).forEach((time, i) => assert.ok(Math.abs(time - i / 30) < 1e-6));
  // No frame is shown before the key frame its group starts with, so groups can be decoded alone.
  let key = null;
  let length = 0;
  for (const packet of movie.packets) {
    if (packet.key) [key, length] = [packet, 0];
    assert.ok(key && packet.time >= key.time);
    assert.ok(++length <= 30);
  }
});

test("a file that isn't a film is refused", async () => {
  const { readMovie } = await import("../lib/film.ts");
  assert.throws(() => readMovie(new ArrayBuffer(64)), /No moov/);
});
