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

test("a maxed-out month of script writing costs less than the plan earns", async () => {
  const { PLAN_CAPS, STRIPE_PLANS } = await import("../lib/plans.ts");
  for (const plan of ["light", "glow"]) {
    // Stripe's US card fee: 2.9% + 30 cents, plus 0.7% for Billing.
    const keptCents = STRIPE_PLANS[plan].cents * (1 - 0.036) - 30;
    assert.ok(PLAN_CAPS[plan].costCentsPerMonth < keptCents, plan);
  }
});
