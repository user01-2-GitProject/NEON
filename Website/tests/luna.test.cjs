const { test } = require("node:test");
const assert = require("node:assert/strict");

test("the default model is a free one, and costs nothing", async () => {
  const { DEFAULT_OPENROUTER_MODEL, estimateCostCents } = await import("../lib/claude.ts");
  assert.match(DEFAULT_OPENROUTER_MODEL, /:free$/);
  assert.equal(estimateCostCents(1_000_000, 1_000_000, DEFAULT_OPENROUTER_MODEL), 0);
});

test("GPT-6 Luna writes at high reasoning with room left for the script", async () => {
  const { modelOptions, modelTimeoutMs } = await import("../lib/model-options.ts");
  const { estimateCostCents } = await import("../lib/claude.ts");
  const o = modelOptions("openai/gpt-6-luna", 8000);
  assert.deepEqual(o.reasoning, { effort: "high" });
  assert.ok(o.max_tokens * 0.2 >= 8000, "high effort may use 80% of the limit for thinking");
  assert.ok(modelOptions("openai/gpt-6-luna", 400).max_tokens >= 16000);
  assert.ok(modelTimeoutMs("openai/gpt-6-luna") > 60_000);
  assert.deepEqual(modelOptions("anthropic/claude-sonnet-4.5", 8000), { max_tokens: 8000 });
  assert.equal(modelTimeoutMs("anthropic/claude-sonnet-4.5"), undefined);
  assert.equal(estimateCostCents(1_000_000, 1_000_000, "openai/gpt-6-luna"), 60);
});
