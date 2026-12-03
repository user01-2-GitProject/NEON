const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

test("the Play feature graphic is a 1024 by 500 PNG", () => {
  const png = readFileSync(join(__dirname, "../../MobileApp/store-assets/play/feature-graphic.png"));

  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 500);
});
