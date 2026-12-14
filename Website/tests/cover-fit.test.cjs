// Uploaded covers are fitted to Apple's rules instead of refused.
const { test } = require("node:test");
const assert = require("node:assert/strict");

async function pngOf(width, height, value = 120) {
  const { encode } = await import("fast-png");
  return Buffer.from(encode({ width, height, data: new Uint8Array(width * height * 3).fill(value), channels: 3 }));
}

test("a cover that already meets Apple's rules is stored as uploaded", async () => {
  const { fitCover } = await import("../lib/cover-fit.ts");
  const good = await pngOf(1400, 1400);
  const out = fitCover(good);
  assert.equal(out.fitted, false);
  assert.equal(out.bytes, good);
  assert.equal(out.contentType, "image/png");
});

test("wide, small and huge pictures come out as squares Apple accepts", async () => {
  const { fitCover } = await import("../lib/cover-fit.ts");
  const { checkCover, imageInfo } = await import("../lib/cover-upload.ts");
  for (const [w, h, side] of [[1600, 900, 1400], [500, 500, 1400], [2000, 1500, 1500], [3400, 3400, 2048]]) {
    const out = fitCover(await pngOf(w, h));
    assert.equal(out.fitted, true, `${w}x${h}`);
    assert.deepEqual(checkCover(out.bytes), { contentType: "image/jpeg" }, `${w}x${h}`);
    assert.equal(imageInfo(out.bytes).width, side, `${w}x${h}`);
  }
});

test("files that aren't JPG or PNG pictures still get a plain answer", async () => {
  const { fitCover } = await import("../lib/cover-fit.ts");
  assert.match(fitCover(Buffer.alloc(0)).error, /empty/);
  assert.match(fitCover(Buffer.from("GIF89a....")).error, /JPG or PNG/);
  const broken = Buffer.concat([(await pngOf(1600, 900)).subarray(0, 40)]);
  assert.match(fitCover(broken).error, /couldn't read/);
});
