const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

let caller;
const queries = [];
mock.module("../lib/reap-runs.ts", { namedExports: { reapStuckRuns: async () => {} } });
mock.module("../lib/require-caller.ts", { namedExports: { requireCaller: async () => caller } });
mock.module("../lib/db.ts", { namedExports: { sql: async (parts) => {
  const q = parts.join("?");
  queries.push(q);
  if (q.includes("llm_calls")) return [{ job: "script", model: "openai/gpt-6-luna", calls: 1, usd: 0.012 }];
  return [{ status: "succeeded", model: "openai/gpt-6-luna", error: null, episode_id: "e1", started_at: "a", finished_at: "b" }];
} } });

const get = async () => {
  const { GET } = await import("../app/api/runs/[id]/route.ts");
  return (await GET(new Request("https://neon.test/api/runs/r1"), { params: Promise.resolve({ id: "r1" }) })).json();
};

test("the owner sees what each step of a run was billed; other members don't", async () => {
  caller = { userId: "u1", role: "owner", ownerApproved: true };
  assert.deepEqual((await get()).costs, [{ job: "script", model: "openai/gpt-6-luna", calls: 1, usd: 0.012 }]);

  queries.length = 0;
  caller = { userId: "u2", role: "member", ownerApproved: false };
  assert.equal("costs" in (await get()), false);
  assert.ok(!queries.some((q) => q.includes("llm_calls")));
});
