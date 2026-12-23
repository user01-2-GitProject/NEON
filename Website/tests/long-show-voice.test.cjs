const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

test("back-to-back turns in the same voice are read as one piece", async () => {
  const { mergeSameVoiceRuns } = await import("../lib/tts.ts");
  // District Daily Dose: Coach has no voice of their own, so both hosts read
  // in the show's voice and the whole script needs only a few pieces.
  const runs = [
    { text: "Welcome back.", voice: "edge:en-US-AndrewNeural" },
    { text: "Big game Sunday.", voice: "" },
    { text: "Sure is.", voice: "edge:en-US-AndrewNeural" },
  ];
  assert.deepEqual(mergeSameVoiceRuns(runs, "edge:en-US-AndrewNeural", 2500), [
    { text: "Welcome back.\n\nBig game Sunday.\n\nSure is.", voice: "edge:en-US-AndrewNeural" },
  ]);
});

test("turns in different voices stay separate, and a piece never passes the limit", async () => {
  const { mergeSameVoiceRuns } = await import("../lib/tts.ts");
  const runs = [
    { text: "a".repeat(10), voice: "one" },
    { text: "b".repeat(10), voice: "two" },
    { text: "c".repeat(10), voice: "two" },
    { text: "d".repeat(10), voice: "two" },
  ];
  const merged = mergeSameVoiceRuns(runs, null, 22);
  assert.deepEqual(merged.map((r) => r.voice), ["one", "two", "two"]);
  assert.ok(merged.every((r) => r.text.length <= 22));
  // The caller's runs are not changed.
  assert.equal(runs[1].text, "b".repeat(10));
});

test("pieces are read a few at a time, in order", async () => {
  const { inBatches } = await import("../lib/in-batches.ts");
  let running = 0;
  let most = 0;
  const out = await inBatches([1, 2, 3, 4, 5, 6, 7], 2, async (n) => {
    running++;
    most = Math.max(most, running);
    await new Promise((r) => setTimeout(r, 5 * (8 - n)));
    running--;
    return n * 10;
  });
  assert.deepEqual(out, [10, 20, 30, 40, 50, 60, 70]);
  assert.equal(most, 2);
});

test("no new pieces start once one has failed", async () => {
  const { inBatches } = await import("../lib/in-batches.ts");
  const started = [];
  await assert.rejects(
    inBatches([1, 2, 3, 4, 5, 6], 2, async (n) => {
      started.push(n);
      if (n === 1) throw new Error("piece 1 failed");
      await new Promise((r) => setTimeout(r, 20));
      return n;
    }),
    /piece 1 failed/,
  );
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(started, [1, 2]);
});

test("a dropped voice stream is tried again before the episode fails", async () => {
  const { withRetries } = await import("../lib/tts.ts");
  let calls = 0;
  const value = await withRetries(async () => {
    calls++;
    if (calls < 3) throw new Error("Stream closed before the synthesis completed (no turn.end received)");
    return "audio";
  }, 3, 0);
  assert.equal(value, "audio");
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(
    withRetries(async () => {
      calls++;
      throw new Error("still down");
    }, 3, 0),
    /still down/,
  );
  assert.equal(calls, 3);
});

test("the hourly check only fails a scheduled run that has stopped making progress", () => {
  const route = readFileSync(join(__dirname, "../app/api/cron/dispatch/route.ts"), "utf8");
  assert.match(route, /coalesce\(heartbeat_at, started_at\) < strftime\('%Y-%m-%dT%H:%M:%fZ','now',\s+case when tts_provider = 'queued' then '-30 minutes' else '-15 minutes' end\)/);
  assert.doesNotMatch(route, /and started_at < strftime/);
});
