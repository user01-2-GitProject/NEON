const test = require("node:test");
const assert = require("node:assert/strict");

test("episode cost is priced by model and never rounds a real call to zero", async () => {
  const { estimateCostCents, DEFAULT_MODEL } = await import("../lib/claude.ts");
  assert.equal(DEFAULT_MODEL, "claude-haiku-5-5");
  // A typical episode: ~20k tokens in, ~8k out.
  assert.equal(estimateCostCents(20_000, 8_000, "claude-haiku-5-5"), 1);
  assert.equal(estimateCostCents(20_000, 8_000, "claude-sonnet-5-5"), 12);
  // Unknown models are priced high so the daily caps err safe.
  assert.equal(estimateCostCents(20_000, 8_000, "some/other-model"), 18);
  assert.equal(estimateCostCents(20_000, 8_000), 18);
  assert.equal(estimateCostCents(0, 0, "claude-haiku-5-5"), 0);
  assert.equal(Number.isInteger(estimateCostCents(1234, 567, "anthropic/claude-haiku-5.5")), true);
});

test("Glow caps stay profitable at $4.99", async () => {
  const { DEFAULT_PLUS_CAPS, DEFAULT_LIMITS } = await import("../lib/limits.ts");
  const keptCents = 499 * 0.85;
  assert.ok(DEFAULT_PLUS_CAPS.costCentsPerDay * 30 < keptCents, "a maxed-out Glow month must cost less than Glow earns");
  assert.ok(DEFAULT_LIMITS.costCentsPerDay < DEFAULT_PLUS_CAPS.costCentsPerDay);
});
