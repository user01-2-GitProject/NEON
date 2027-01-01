// Cloned voices against a real SQLite copy of the D1 schema: consent is
// required and recorded, only the show's owner manages them, a clone reads
// only its own show, and the recording stays in R2 under voice-samples/.
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

let sql;
let bucket;
const engineCalls = [];

beforeEach(async () => {
  const { useDriver, sql: tag } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  sql = tag;
  const objects = new Map();
  bucket = {
    objects,
    put: async (key, value, opts) => void objects.set(key, { bytes: new Uint8Array(value), type: opts?.httpMetadata?.contentType }),
    get: async (key) => {
      const o = objects.get(key);
      return o ? { arrayBuffer: async () => o.bytes.buffer, httpMetadata: { contentType: o.type } } : null;
    },
    delete: async (key) => void objects.delete(key),
  };
  (await import("../lib/voice-clones.ts")).useSampleBucket(bucket);
  engineCalls.length = 0;
  const engine = await import("../lib/voice-clone-engine.ts");
  engine.setRetryDelay(0);
  engine.useVoiceEngine({
    fetch: async (url, init) => {
      const form = init.body;
      engineCalls.push({ url, text: form.get("text"), ref: form.get("reference"), exaggeration: form.get("exaggeration") });
      return new Response(new Uint8Array([0xff, 0xfb, engineCalls.length]), { headers: { "content-type": "audio/mpeg" } });
    },
  });
});

async function user(email, role = "member") {
  return (await sql`insert into users (email, role, owner_approved, is_subscriber) values (${email}, ${role}, ${role === "owner"}, 1) returning id`)[0].id;
}
async function show(userId, title = "Rarely Make History") {
  return (await sql`insert into shows (user_id, title) values (${userId}, ${title}) returning id`)[0].id;
}
const caller = (userId, role = "member") => ({ userId, email: "x@example.com", role, ownerApproved: role === "owner", tokenId: null, tokenLabel: null });

function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (name in modules) return modules[name];
    if (name === "node:crypto") return require("node:crypto");
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

async function routes(who) {
  const common = {
    "next/server": require("next/server"),
    "@/lib/db": { sql },
    "@/lib/limits": await import("../lib/limits.ts"),
    "@/auth": { auth: async () => null },
    "@/lib/current-user": { currentCaller: async () => who },
    "@/lib/show-access": require("../lib/show-access.ts"),
    "@/lib/preview": require("../lib/preview.ts"),
    "@/lib/voice-clones": await import("../lib/voice-clones.ts"),
    "@/lib/errors": { sanitizeError: (e) => (e instanceof Error ? e.message : String(e)) },
  };
  const access = load("lib/voice-clone-access.ts", common);
  const withAccess = { ...common, "@/lib/voice-clone-access": access, "@/lib/voice-clone-engine": await import("../lib/voice-clone-engine.ts") };
  return {
    list: load("app/api/shows/[id]/voices/route.ts", common),
    one: load("app/api/shows/[id]/voices/[voiceId]/route.ts", withAccess),
    preview: load("app/api/shows/[id]/voices/[voiceId]/preview/route.ts", withAccess),
  };
}

function upload(showId, fields) {
  const form = new FormData();
  if (fields.file !== null) form.set("file", new Blob([new Uint8Array(fields.size ?? 64 * 1024)], { type: fields.type ?? "audio/wav" }), "cleo.wav");
  for (const k of ["speaker", "name", "consent"]) if (fields[k] !== undefined) form.set(k, fields[k]);
  return new Request(`https://x/api/shows/${showId}/voices`, { method: "POST", body: form });
}
const params = (id, voiceId) => ({ params: Promise.resolve({ id, voiceId }) });

test("voice ids: clone:<uuid> is a clone, anything else isn't", async () => {
  const { cloneIdOf, isCloneVoice } = await import("../lib/voice-clones.ts");
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assert.equal(cloneIdOf(`clone:${id}`), id);
  assert.equal(cloneIdOf(`CLONE:${id.toUpperCase()}`), id);
  assert.equal(cloneIdOf("clone:../../etc"), null);
  assert.equal(isCloneVoice("edge:en-US-AndrewNeural"), false);
  assert.equal(isCloneVoice("cleo"), false);
});

test("adding a voice needs the speaker's consent, and records it", async () => {
  const owner = await user("jimmy@example.com");
  const showId = await show(owner);
  const r = await routes(caller(owner));

  const noConsent = await r.list.POST(upload(showId, { speaker: "Cleo" }), params(showId));
  assert.equal(noConsent.status, 400);
  assert.match((await noConsent.json()).error, /agreed/);
  const noSpeaker = await r.list.POST(upload(showId, { consent: "yes" }), params(showId));
  assert.equal(noSpeaker.status, 400);
  const tooShort = await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes", size: 1000 }), params(showId));
  assert.equal(tooShort.status, 400);
  const notAudio = await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes", type: "image/png" }), params(showId));
  assert.equal(notAudio.status, 400);
  assert.equal(bucket.objects.size, 0);

  const ok = await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes" }), params(showId));
  assert.equal(ok.status, 201);
  const { voice } = await ok.json();
  assert.match(voice.voice, /^clone:[0-9a-f-]{36}$/);
  assert.equal(voice.name, "Cleo");
  assert.match(voice.consent.statement, /Cleo has agreed to have their voice cloned .*"Rarely Make History"/);
  assert.equal(voice.sample_key, undefined, "storage keys aren't sent to the client");

  const row = (await sql`select * from voice_clones`)[0];
  assert.equal(row.consent_by_user_id, owner);
  assert.equal(row.consent_speaker, "Cleo");
  assert.equal(row.sample_key, `voice-samples/${showId}/${voice.id}`);
  assert.ok(bucket.objects.has(row.sample_key));
});

test("only the show's owner (or an approved site owner) can see or add its voices", async () => {
  const owner = await user("jimmy@example.com");
  const stranger = await user("someone@example.com");
  const admin = await user("admin@example.com", "owner");
  const showId = await show(owner);

  const r = await routes(caller(stranger));
  assert.equal((await r.list.GET(new Request("https://x"), params(showId))).status, 404);
  assert.equal((await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes" }), params(showId))).status, 404);
  assert.equal(bucket.objects.size, 0);

  const a = await routes(caller(admin, "owner"));
  assert.equal((await a.list.GET(new Request("https://x"), params(showId))).status, 200);
});

test("a stranger can't hear, download or remove another show's voice", async () => {
  const owner = await user("jimmy@example.com");
  const stranger = await user("someone@example.com");
  const showId = await show(owner);
  const theirShow = await show(stranger, "My show");
  const mine = await routes(caller(owner));
  const { voice } = await (await mine.list.POST(upload(showId, { speaker: "Cleo", consent: "yes" }), params(showId))).json();

  const r = await routes(caller(stranger));
  assert.equal((await r.one.GET(new Request("https://x"), params(showId, voice.id))).status, 404);
  // Asking through their own show id doesn't work either.
  assert.equal((await r.one.GET(new Request("https://x"), params(theirShow, voice.id))).status, 404);
  assert.equal((await r.preview.POST(new Request("https://x", { method: "POST", body: "{}" }), params(theirShow, voice.id))).status, 404);
  assert.equal((await r.one.DELETE(new Request("https://x"), params(theirShow, voice.id))).status, 404);
  assert.equal(engineCalls.length, 0);

  const got = await mine.one.GET(new Request("https://x"), params(showId, voice.id));
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("cache-control"), "private, no-store");
});

test("the owner hears the clone; the engine gets the recording and settings", async () => {
  const owner = await user("jimmy@example.com");
  const showId = await show(owner);
  const r = await routes(caller(owner));
  const { voice } = await (await r.list.POST(upload(showId, { speaker: "Patrick", consent: "yes" }), params(showId))).json();
  const res = await r.preview.POST(
    new Request("https://x", { method: "POST", body: JSON.stringify({ text: "Short sentences. Like this." }) }),
    params(showId, voice.id),
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "audio/mpeg");
  assert.equal(engineCalls[0].text, "Short sentences. Like this.");
  assert.equal(engineCalls[0].exaggeration, "0.5");
  assert.equal((await engineCalls[0].ref.arrayBuffer()).byteLength, 64 * 1024);
});

test("episodes read in a cloned voice only for its own show", async () => {
  const owner = await user("jimmy@example.com");
  const showId = await show(owner);
  const otherShow = await show(owner, "Other show");
  const r = await routes(caller(owner));
  const { voice } = await (await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes" }), params(showId))).json();
  const { synthesize } = await import("../lib/tts.ts");

  const hosts = [
    { name: "Cleo", voice: voice.voice },
    { name: "Patrick", voice: voice.voice },
  ];
  const out = await synthesize("Cleo: Hello there.\nPatrick: Hi Cleo.", null, hosts, { showId });
  assert.equal(out.provider, "clone");
  assert.deepEqual(engineCalls.map((c) => c.text), ["Hello there.", "Hi Cleo."]);

  await assert.rejects(() => synthesize("Hello.", voice.voice, null, { showId: otherShow }), /different show/);
  await assert.rejects(() => synthesize("Hello.", voice.voice), /different show/);
});

test("a voice a host still uses can't be removed; an unused one can, and the consent record stays", async () => {
  const owner = await user("jimmy@example.com");
  const showId = await show(owner);
  const r = await routes(caller(owner));
  const { voice } = await (await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes" }), params(showId))).json();
  await sql`update shows set hosts = ${JSON.stringify([{ name: "Cleo", voice: voice.voice }])} where id = ${showId}`;

  const blocked = await r.one.DELETE(new Request("https://x"), params(showId, voice.id));
  assert.equal(blocked.status, 409);
  assert.match((await blocked.json()).error, /Cleo still reads in this voice/);

  await sql`update shows set hosts = '[]' where id = ${showId}`;
  assert.equal((await r.one.DELETE(new Request("https://x"), params(showId, voice.id))).status, 200);
  assert.equal(bucket.objects.size, 0, "the recording is deleted");
  const row = (await sql`select deleted_at, consent_statement from voice_clones`)[0];
  assert.ok(row.deleted_at);
  assert.match(row.consent_statement, /Cleo/);
  const list = await (await r.list.GET(new Request("https://x"), params(showId))).json();
  assert.equal(list.voices.length, 0);

  const { synthesize } = await import("../lib/tts.ts");
  await assert.rejects(() => synthesize("Hello.", voice.voice, null, { showId }), /was removed/);
});

test("cloned voices are for NEON Glow, 4 episodes in 30 days", async (t) => {
  const previous = process.env.OWNER_EMAILS;
  process.env.OWNER_EMAILS = "a@example.com";
  t.after(() => { if (previous === undefined) delete process.env.OWNER_EMAILS; else process.env.OWNER_EMAILS = previous; });
  const { synthesize } = await import("../lib/tts.ts");
  const uid = await user("a@example.com");
  const sid = await show(uid);
  const { list, preview } = await routes(caller(uid));
  const added = await (await list.POST(upload(sid, { speaker: "Cleo", consent: "yes" }), params(sid))).json();
  const voice = `clone:${added.voice.id}`;
  await sql`update shows set voice_id = ${voice} where id = ${sid}`;
  const read = () => synthesize("Hello there.", voice, null, { userId: uid, showId: sid });

  await sql`insert into runs (show_id, status) values (${sid}, 'done'), (${sid}, 'done'), (${sid}, 'done')`;
  await read(); // the 4th
  await sql`insert into runs (show_id, status) values (${sid}, 'done')`;
  await assert.rejects(read(), /all 4 cloned-voice episodes/);
  await sql`update users set role = 'owner', owner_approved = 1 where id = ${uid}`;
  await read(); // owners have no limit

  for (const light of [0, 1]) {
    await sql`update users set role = 'member', is_subscriber = 0, is_lights = ${light} where id = ${uid}`;
    await assert.rejects(read(), /come with NEON Glow/);
    assert.equal((await list.POST(upload(sid, { speaker: "Pat", consent: "yes" }), params(sid))).status, 403);
    assert.equal((await preview.POST(new Request("https://x", { method: "POST", body: "{}" }), params(sid, added.voice.id))).status, 403);
  }
});

test("the open preview route refuses cloned voices", () => {
  const src = readFileSync("app/api/preview/route.ts", "utf8");
  assert.match(src, /if \(isCloneVoice\(voice\)\)/);
});

test("members may manage their own shows' voices through the app (routes check ownership)", async () => {
  const { isCreatorPath } = await import("../lib/api-tokens.ts");
  const s = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const v = "1f8fad5b-d9cb-469f-a165-70867728950e";
  assert.equal(isCreatorPath(`/api/shows/${s}/voices`, "POST"), true);
  assert.equal(isCreatorPath(`/api/shows/${s}/voices/${v}`, "DELETE"), true);
  assert.equal(isCreatorPath(`/api/shows/${s}/voices/${v}/preview`, "POST"), true);
  assert.equal(isCreatorPath(`/api/shows/${s}/voices/${v}`, "POST"), false);
  assert.equal(isCreatorPath(`/api/shows/${s}/voices/${v}`, "PATCH"), false);
});

test("the voice server splits text into sentence-sized pieces", () => {
  const src = readFileSync("containers/voice/server.py", "utf8");
  assert.match(src, /MAX_SENTENCES_PER_CHUNK = 1/, "one sentence per pass, like the ear-approved renders");
  assert.match(src, /-ar", "24000"/, "24 kHz mono, matching the free voices so joined mp3s play through");
});

test("nightly backup includes the consent records", () => {
  assert.match(readFileSync("worker.ts", "utf8"), /"voice_clones"/);
});

test("an episode in cloned voices records on the server, one short piece per queue message, then publishes", async () => {
  const owner = await user("jimmy@example.com");
  const showId = await show(owner);
  const r = await routes(caller(owner));
  const cleo = (await (await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes" }), params(showId))).json()).voice;
  const patrick = (await (await r.list.POST(upload(showId, { speaker: "Patrick", consent: "yes" }), params(showId))).json()).voice;
  await sql`update shows set hosts = ${JSON.stringify([{ name: "Cleo", voice: cleo.voice }, { name: "Patrick", voice: patrick.voice }])} where id = ${showId}`;
  const long = "This is a sentence about history that goes on a while. ".repeat(13).trim(); // ~720 chars
  const script = `Cleo: ${long}\nPatrick: Huh. Okay.`;
  const episodeId = (await sql`insert into episodes (show_id, title, script) values (${showId}, 'Ep 1', ${script}) returning id`)[0].id;
  const runId = (await sql`insert into runs (show_id, episode_id, status) values (${showId}, ${episodeId}, 'done') returning id`)[0].id;

  const queued = [];
  const render = load("lib/clone-render.ts", {
    "@/lib/db": { sql },
    "@/lib/jobs": { enqueueJob: async (job) => void queued.push(job) },
    "@/lib/retry-wait": await import("../lib/retry-wait.ts"),
    "@/lib/script-review": await import("../lib/script-review.ts"),
    "@/lib/voice-clones": await import("../lib/voice-clones.ts"),
    "@/lib/voice-credit": await import("../lib/voice-credit.ts"),
    "@/sentry.server.config": { captureServerException: () => {} },
    "@/lib/generate-episode-audio": await import("../lib/generate-episode-audio.ts"),
  });
  assert.equal(render.showUsesClone({ voice_id: null, hosts: [{ name: "Cleo", voice: cleo.voice }] }), true);
  assert.equal(render.showUsesClone({ voice_id: "edge:en-US-AndrewNeural", hosts: "[]" }), false);

  assert.equal(await render.startCloneRender(episodeId, runId), true);
  assert.equal(await render.startCloneRender(episodeId, runId), false, "a second caller doesn't start it twice");
  assert.equal(queued.length, 1);

  let steps = 0;
  while (queued.length) {
    const job = queued.shift();
    assert.equal(job.kind, "audio");
    await render.cloneRenderStep(job.episodeId, job.runId);
    steps++;
  }
  assert.equal(steps, 3, "Cleo's long run is split in two pieces, then Patrick's");
  assert.ok(engineCalls.every((c) => c.text.length <= 600));
  const ep = (await sql`select status, audio_url from episodes where id = ${episodeId}`)[0];
  assert.equal(ep.status, "published");
  const run = (await sql`select status, tts_provider from runs where id = ${runId}`)[0];
  assert.deepEqual([run.status, run.tts_provider], ["done", "clone"]);

  // A finished episode isn't recorded again.
  assert.equal(await render.startCloneRender(episodeId, runId), false);
});

test("a piece that fails three times stops the recording; asking again resumes from the last finished piece", async () => {
  const owner = await user("jimmy@example.com");
  const showId = await show(owner);
  const r = await routes(caller(owner));
  const cleo = (await (await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes" }), params(showId))).json()).voice;
  await sql`update shows set voice_id = ${cleo.voice}, hosts = ${JSON.stringify([{ name: "Cleo", voice: cleo.voice }])} where id = ${showId}`;
  const script = "Line one is here. ".repeat(60).trim(); // ~1080 chars -> 2500-char unit, then 2 clone pieces
  const episodeId = (await sql`insert into episodes (show_id, title, script) values (${showId}, 'Ep', ${script}) returning id`)[0].id;
  const runId = (await sql`insert into runs (show_id, episode_id, status) values (${showId}, ${episodeId}, 'done') returning id`)[0].id;
  const queued = [];
  const render = load("lib/clone-render.ts", {
    "@/lib/db": { sql },
    "@/lib/jobs": { enqueueJob: async (job) => void queued.push(job) },
    "@/lib/retry-wait": await import("../lib/retry-wait.ts"),
    "@/lib/script-review": await import("../lib/script-review.ts"),
    "@/lib/voice-clones": await import("../lib/voice-clones.ts"),
    "@/lib/voice-credit": await import("../lib/voice-credit.ts"),
    "@/sentry.server.config": { captureServerException: () => {} },
    "@/lib/generate-episode-audio": await import("../lib/generate-episode-audio.ts"),
  });
  const engine = await import("../lib/voice-clone-engine.ts");
  let calls = 0;
  engine.useVoiceEngine({
    fetch: async () => (++calls >= 2 && calls <= 4 ? new Response("boom", { status: 500 }) : new Response(new Uint8Array([0xff, 0xfb, calls]))),
  });
  await render.startCloneRender(episodeId, runId);
  await render.cloneRenderStep(episodeId, runId); // piece 1 ok
  for (const tries of [0, 1]) {
    await render.cloneRenderStep(episodeId, runId, sql, { tries });
    assert.equal(queued.at(-1).tries, tries + 1);
    assert.equal((await sql`select status from runs where id = ${runId}`)[0].status, "running", "nobody sees a failure that is being retried");
  }
  await assert.rejects(() => render.cloneRenderStep(episodeId, runId, sql, { tries: 2 }), /Cloned voice failed \(500\)/);
  assert.equal((await sql`select status from runs where id = ${runId}`)[0].status, "failed");
  queued.length = 0;
  assert.equal(await render.startCloneRender(episodeId, runId), true, "retry re-claims the failed run");
  await render.cloneRenderStep(episodeId, runId);
  assert.equal((await sql`select status from episodes where id = ${episodeId}`)[0].status, "published");
  assert.equal(calls, 5, "the finished first piece wasn't recorded again");
});

test("the engine retries while the container is still starting, then speaks", async () => {
  const owner = await user("jimmy@example.com");
  const showId = await show(owner);
  const r = await routes(caller(owner));
  const { voice } = await (await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes" }), params(showId))).json();

  // First start after a deploy: the container answers 503 until placed.
  const engine = await import("../lib/voice-clone-engine.ts");
  let calls = 0;
  engine.useVoiceEngine({
    fetch: async () => (++calls <= 2 ? new Response("starting", { status: 503 }) : new Response(new Uint8Array([0xff, 0xfb, 1]))),
  });
  const res = await r.preview.POST(
    new Request("https://x", { method: "POST", body: JSON.stringify({ text: "Hello there." }) }),
    params(showId, voice.id),
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "audio/mpeg");
  assert.equal(calls, 3, "two 503s retried, third call spoke");
});

test("after five 503s the preview fails instead of retrying forever", async () => {
  const owner = await user("jimmy@example.com");
  const showId = await show(owner);
  const r = await routes(caller(owner));
  const { voice } = await (await r.list.POST(upload(showId, { speaker: "Cleo", consent: "yes" }), params(showId))).json();

  const engine = await import("../lib/voice-clone-engine.ts");
  let calls = 0;
  engine.useVoiceEngine({
    fetch: async () => {
      calls++;
      return new Response("starting", { status: 503 });
    },
  });
  const res = await r.preview.POST(
    new Request("https://x", { method: "POST", body: JSON.stringify({ text: "Hello there." }) }),
    params(showId, voice.id),
  );
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /Cloned voice failed \(503\): starting/);
  assert.equal(calls, 5, "one try plus four retries, then it gives up");
});
