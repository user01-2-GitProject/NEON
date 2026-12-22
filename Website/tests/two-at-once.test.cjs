// Two episodes at the same time, and long ones that don't break: job lanes,
// audio recorded in pieces, and a cost log that keeps overlapping runs apart.
const { test, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

process.env.STORAGE_PROVIDER = "r2"; // as in production
const env = {};
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env }) } });

// Plain mp3 frames (44.1 kHz mono 128k), each marked so order can be checked.
const FRAME = 417;
function mp3(mark, frames = 4) {
  const out = new Uint8Array(FRAME * frames);
  for (let i = 0; i < frames; i++) out.set([0xff, 0xfb, 0x90, 0xc0, mark], i * FRAME);
  return out;
}

let sql;
beforeEach(async () => {
  for (const key of Object.keys(env)) delete env[key];
  const { useDriver, sql: tag } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  sql = tag;
});

function queue() {
  const sent = [];
  return { sent, send: async (job, opts) => void sent.push({ job, opts }) };
}

test("new episodes take turns between the two lanes and stay in theirs", async () => {
  const { enqueueJob } = await import("../lib/jobs.ts");
  env.JOBS = queue();
  env.JOBS_2 = queue();
  const generate = (runId) => ({ kind: "generate", runId, args: ["s"] });
  await Promise.all(["a", "b", "c", "d"].map((id) => enqueueJob(generate(id), async () => {})));
  assert.equal(env.JOBS.sent.length, 2);
  assert.equal(env.JOBS_2.sent.length, 2);

  await enqueueJob({ kind: "audio", runId: "a", episodeId: "e", lane: 2, tries: 1 }, async () => {}, 30);
  assert.deepEqual(env.JOBS_2.sent.at(-1), { job: { kind: "audio", runId: "a", episodeId: "e", lane: 2, tries: 1 }, opts: { delaySeconds: 30 } });
  // A script that starts its own recording keeps it in the lane it was written in.
  const { inLane } = await import("../lib/audio-tools.ts");
  for (const n of [2, 2, 2]) await inLane(n, () => enqueueJob({ kind: "audio", runId: "b", episodeId: "e" }, async () => {}));
  assert.equal(env.JOBS_2.sent.length, 6);
  // The live channel keeps to its own lane, and doesn't use up a turn.
  await enqueueJob({ kind: "live-channel", wake: true, force: false }, async () => {});
  assert.equal(env.JOBS.sent.at(-1).job.kind, "live-channel");
});

test("with only the first queue (previews), everything goes there", async () => {
  const { enqueueJob } = await import("../lib/jobs.ts");
  env.JOBS = queue();
  await enqueueJob({ kind: "audio", runId: "a", episodeId: "e", lane: 2 }, async () => {});
  assert.equal(env.JOBS.sent[0].job.lane, 1);
});

test("each lane has an audio container of its own", async () => {
  const { audioTools, inLane } = await import("../lib/audio-tools.ts");
  env.AUDIO_TOOLS = { idFromName: (n) => n, get: (id) => id };
  const [one, two, none] = await Promise.all([inLane(1, audioTools), inLane(2, audioTools), audioTools()]);
  assert.deepEqual([one, two, none], ["audio", "audio-2", "audio"]);
});

/** An in-memory R2 bucket that streams like the real one. */
function r2() {
  const files = new Map();
  let biggest = 0;
  const head = (key, bytes) => ({ key, size: bytes.length, httpMetadata: { contentType: "audio/mpeg" } });
  return {
    files,
    biggest: () => biggest,
    put: async (key, value) => {
      if (value instanceof ReadableStream) {
        const parts = [];
        for await (const part of value) {
          biggest = Math.max(biggest, part.length);
          parts.push(part);
        }
        value = Buffer.concat(parts);
      }
      files.set(key, new Uint8Array(value));
    },
    get: async (key, opts) => {
      const all = files.get(key);
      if (!all) return null;
      const bytes = opts?.range ? all.slice(opts.range.offset, opts.range.offset + opts.range.length) : all;
      return { ...head(key, all), arrayBuffer: async () => bytes.slice().buffer, body: new Response(bytes).body };
    },
    head: async (key) => (files.has(key) ? head(key, files.get(key)) : null),
    list: async ({ prefix, cursor }) => {
      const keys = [...files.keys()].filter((k) => k.startsWith(prefix)).sort();
      const at = Number(cursor ?? 0);
      return { objects: keys.slice(at, at + 2).map((k) => head(k, files.get(k))), truncated: at + 2 < keys.length, cursor: String(at + 2) };
    },
    delete: async (keys) => void [keys].flat().forEach((k) => files.delete(k)),
  };
}
globalThis.FixedLengthStream = class {
  constructor(size) {
    let seen = 0;
    return new TransformStream({
      transform(chunk, c) { seen += chunk.length; c.enqueue(chunk); },
      flush() { if (seen !== size) throw new TypeError(`expected ${size} bytes, got ${seen}`); },
    });
  }
};

test("R2: an episode is joined one piece at a time and read back by range", async () => {
  const { R2Storage } = await import("../lib/storage.ts");
  env.AUDIO = r2();
  const storage = new R2Storage();
  for (let i = 0; i < 5; i++) await storage.putPiece("run-1", `${i}`, mp3(i));
  await storage.putPiece("run-10", "other", mp3(9));
  const pieces = await storage.listPieces("run-1");
  assert.deepEqual(pieces.map((p) => p.name), ["0", "1", "2", "3", "4"], "every page is read, and only this run's");
  async function* all() { for (const p of pieces) yield await storage.getPiece("run-1", p.name); }
  const size = 5 * 4 * FRAME;
  await storage.putChunks("ep", all(), size, "audio/mpeg");
  assert.equal(env.AUDIO.biggest(), 4 * FRAME, "never more than one piece at a time");
  assert.deepEqual(await storage.info("ep"), { size, contentType: "audio/mpeg" });
  const part = new Uint8Array(await new Response(await storage.read("ep", 4 * FRAME, 5)).arrayBuffer());
  assert.deepEqual([...part], [0xff, 0xfb, 0x90, 0xc0, 1]);

  await assert.rejects(storage.putChunks("half", all(), size + 1, "audio/mpeg"));
  assert.equal(await storage.info("half"), null, "a half-written episode is never saved");
  await storage.deletePieces("run-1");
  assert.equal((await storage.listPieces("run-1")).length, 0);
  assert.equal((await storage.listPieces("run-10")).length, 1);
});

const HOSTS = [{ name: "Ana", voice: "edge:en-US-AvaNeural" }, { name: "Ben", voice: "edge:en-US-AndrewNeural" }];

test("a script is cut between speakers and sentences, and nothing is lost", async () => {
  const { planPieces } = await import("../lib/episode-pieces.ts");
  const script = Array.from({ length: 400 }, (_, i) => `${i % 2 ? "Ben" : "Ana"}: Line number ${i} says one thing. Then it says another.`).join("\n");
  const pieces = await planPieces(script, HOSTS[0].voice, HOSTS);
  assert.ok(pieces.length > 5);
  const lines = pieces.map((p) => p.line);
  assert.equal(lines.map((l) => l.text).join(" "), script.replace(/^(Ana|Ben): /gm, "").replace(/\n/g, " "));
  for (const line of lines) {
    const n = Number(/number (\d+)/.exec(line.text)[1]);
    assert.equal(line.voice, HOSTS[n % 2].voice, "every line keeps its own host's voice");
    assert.match(line.text, /\.$/);
  }
  assert.ok(lines.every((l) => l.text.length <= 2500));

  const again = await planPieces(script, HOSTS[0].voice, HOSTS);
  assert.deepEqual(again.map((p) => p.id), pieces.map((p) => p.id), "the same script gives the same pieces");
  const recast = await planPieces(script, HOSTS[0].voice, [HOSTS[0], { name: "Ben", voice: "edge:en-GB-RyanNeural" }]);
  assert.ok(recast.every((p, i) => (p.id !== pieces[i].id) === (i % 2 === 1)), "a new voice never reuses old audio, and the other host's lines stay");
});

test("two long episodes recorded at the same time each come out whole, in order, in one file", async () => {
  const { planPieces, recordNextPiece, joinPieces } = await import("../lib/episode-pieces.ts");
  const { inLane } = await import("../lib/audio-tools.ts");
  env.AUDIO = r2();
  const spoken = { audio: [], "audio-2": [] };
  env.AUDIO_TOOLS = {
    idFromName: (n) => n,
    get: (name) => ({
      fetch: async (url, init) => {
        if (url.endsWith("/join")) {
          const parts = [];
          for (let i = 0; init.body.get(`part${i}`); i++) parts.push(Buffer.from(await init.body.get(`part${i}`).arrayBuffer()));
          return new Response(Buffer.concat(parts));
        }
        const { text } = JSON.parse(init.body);
        spoken[name].push(text);
        return new Response(mp3(Number(/number (\d+)/.exec(text)[1])));
      },
    }),
  };
  const make = (who, lane) => inLane(lane, async () => {
    const script = Array.from({ length: 120 }, (_, i) => `${i % 2 ? "Ben" : "Ana"}: ${who} line number ${i} is here, and it goes on for a little while longer.`).join("\n");
    const pieces = await planPieces(script, HOSTS[0].voice, HOSTS);
    assert.ok(pieces.length > 2);
    while (!(await recordNextPiece(`run-${who}`, pieces, {})));
    return joinPieces(`run-${who}`, `ep-${who}`, pieces);
  });
  const [a, b] = await Promise.all([make("first", 1), make("second", 2)]);
  for (const [who, made, lane] of [["first", a, "audio"], ["second", b, "audio-2"]]) {
    assert.ok(spoken[lane].length === 120 && spoken[lane].every((t) => t.startsWith(who)), "each episode stays in its own container");
    const file = env.AUDIO.files.get(`episodes/ep-${who}`);
    assert.equal(file.length, made.size);
    const marks = Array.from({ length: file.length / FRAME }, (_, i) => file[i * FRAME + 4]);
    assert.deepEqual(marks, Array.from({ length: 480 }, (_, i) => Math.floor(i / 4)), "every line once, in order");
    assert.ok(Math.abs(made.seconds - (480 * 1152) / 44100) <= 1);
  }
});

test("scheduled recordings that stopped are picked up again, a few times at most", async () => {
  const { resumeRecordings } = await import("../lib/clone-render.ts");
  env.JOBS = queue();
  await sql`insert into shows (id, title) values ('s', 'Show')`;
  const run = async (id, { hours = 1, provider = "queued", attempts = 1, status = "failed", error = null } = {}) => {
    await sql`insert into episodes (id, show_id, title, script) values (${`e-${id}`}, 's', 'T', 'Words.')`;
    await sql`insert into runs (id, show_id, episode_id, status, tts_provider, attempt_count, error, scheduled_for)
      values (${id}, 's', ${`e-${id}`}, ${status}, ${provider}, ${attempts}, ${error}, ${new Date(Date.now() - hours * 3600_000).toISOString()})`;
  };
  await run("stopped");
  await run("old", { hours: 30 });
  await run("tired", { hours: 2, attempts: 5 });
  await run("script-failed", { hours: 3, provider: null });
  await run("going", { hours: 4, status: "running" });
  await run("held", { hours: 5, error: "Held as a draft: the script still gives the wrong date." });
  await resumeRecordings();
  assert.deepEqual(env.JOBS.sent.map((s) => s.job.runId), ["stopped"]);
  await resumeRecordings();
  assert.equal(env.JOBS.sent.length, 1, "one under way isn't started twice");
});

test("costs of two overlapping runs land on the right run", async () => {
  const { trackCosts, setCostRun } = await import("../lib/cost-log.ts");
  const { llmFetch } = await import("../lib/llm-router.ts");
  await sql`insert into shows (id, title) values ('s', 'Show')`;
  await sql`insert into runs (id, show_id, status) values ('a', 's', 'running'), ('b', 's', 'running')`;
  const call = (cost, ms) =>
    llmFetch("writer", { method: "POST", headers: {}, body: JSON.stringify({ model: "m", messages: [] }) }, {
      send: async () => {
        await new Promise((r) => setTimeout(r, ms));
        return Response.json({ choices: [{ message: { content: "x" } }], usage: { prompt_tokens: 1, completion_tokens: 1, cost } });
      },
    });
  const episode = (id, cost) => trackCosts(sql, null, async () => {
    setCostRun(id);
    // Parts of a long script are written side by side.
    await Promise.all([call(cost, 15), call(cost, 5), call(cost, 10)]);
  });
  await Promise.all([episode("a", 0.01), episode("b", 0.5)]);
  const rows = await sql`select run_id, count(*) as n, round(sum(usd), 4) as usd from llm_calls group by run_id order by run_id`;
  assert.deepEqual(rows.map((r) => [r.run_id, r.n, r.usd]), [["a", 3, 0.03], ["b", 3, 1.5]]);
});

test("a failed piece waits longer each time for the free voices, and gives up soon on anything else", async () => {
  const { retryWait } = await import("../lib/retry-wait.ts");
  const dropped = new Error("Free voice failed (Microsoft Edge): Stream closed before the synthesis completed");
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => retryWait(n, dropped)), [30, 120, 300, 600, null]);
  assert.deepEqual([1, 2, 3].map((n) => retryWait(n, new Error("no key"))), [30, 30, null]);
});

test("a dropped line never costs the lines already recorded", async () => {
  const { planPieces, recordNextPiece } = await import("../lib/episode-pieces.ts");
  const { getStorage } = await import("../lib/storage.ts");
  env.AUDIO = r2();
  const asked = [];
  let down = true;
  env.AUDIO_TOOLS = {
    idFromName: (n) => n,
    get: () => ({
      fetch: async (url, init) => {
        if (url.endsWith("/join")) return new Response(Buffer.from(await init.body.get("part0").arrayBuffer()));
        const n = Number(/number (\d+)/.exec(JSON.parse(init.body).text)[1]);
        asked.push(n);
        return n === 3 && down ? new Response("Stream closed", { status: 500 }) : new Response(mp3(n));
      },
    }),
  };
  const script = Array.from({ length: 6 }, (_, i) => `${i % 2 ? "Ben" : "Ana"}: Line number ${i} is here.`).join("\n");
  const pieces = await planPieces(script, HOSTS[0].voice, HOSTS);
  assert.equal(await recordNextPiece("run-drop", pieces, {}), false, "progress is kept, not thrown away");
  assert.equal((await getStorage().listPieces("run-drop")).length, 3);
  await assert.rejects(recordNextPiece("run-drop", pieces, {}), /Free voice failed/, "no progress at all is a failure");
  down = false;
  assert.equal(await recordNextPiece("run-drop", pieces, {}), true);
  for (const n of [0, 1, 2, 4, 5]) assert.equal(asked.filter((a) => a === n).length, 1, `line ${n} is recorded once`);
});
