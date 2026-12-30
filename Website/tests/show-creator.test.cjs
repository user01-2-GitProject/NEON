// The in-app show creator: members may create their own shows, generate,
// make audio and cancel, but only for shows they own; owners keep full access.
const { test } = require("node:test");
const assert = require("node:assert/strict");

// The membership settings are read from the real database: none saved, so off.
require("../lib/db.ts").useDriver(require("../lib/db-sqlite.ts").createSqliteClient(":memory:"));
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const SHOW = "11111111-1111-4111-8111-111111111111";
const RUN = "22222222-2222-4222-8222-222222222222";
const EP = "33333333-3333-4333-8333-333333333333";
const MEMBER = { userId: "user-1", email: "m@example.com", role: "member", ownerApproved: false, tokenId: "t", tokenLabel: "app" };

function load(file, modules) {
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (name in modules) return modules[name];
    if (name === "next/server") return require("next/server");
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

// A fake sql tag: answers each query by the first matching pattern.
function fakeSql(answers) {
  const calls = [];
  const fn = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    for (const [re, rows] of answers) if (re.test(text)) return typeof rows === "function" ? rows(values) : rows;
    return [];
  };
  fn.calls = calls;
  return fn;
}

test("creator paths are open to members, everything else stays owner-only", async () => {
  const { isCreatorPath, bearerRequestAllowed } = await import("../lib/api-tokens.ts");
  assert.equal(isCreatorPath("/api/shows/spec", "POST"), true);
  assert.equal(isCreatorPath("/api/shows/four-questions", "POST"), true);
  assert.equal(isCreatorPath(`/api/shows/${SHOW}/lines`, "PATCH"), true);
  assert.equal(isCreatorPath(`/api/shows/${SHOW}/lines`, "DELETE"), false);
  assert.equal(isCreatorPath(`/api/shows/${SHOW}/generate`, "POST"), true);
  assert.equal(isCreatorPath(`/api/runs/${RUN}/cancel`, "POST"), true);
  assert.equal(isCreatorPath(`/api/episodes/${EP}/audio`, "POST", "application/json"), true);
  // Uploading an mp3 into an episode stays owner-only.
  assert.equal(isCreatorPath(`/api/episodes/${EP}/audio`, "POST", "multipart/form-data; boundary=x"), false);
  assert.equal(isCreatorPath(`/api/episodes/${EP}/audio`, "POST", null), false);
  for (const [path, method] of [
    ["/api/shows", "POST"],
    [`/api/shows/${SHOW}`, "PATCH"],
    [`/api/shows/${SHOW}`, "DELETE"],
    [`/api/shows/${SHOW}/generate`, "GET"],
    ["/api/shows/spec/../generate", "POST"],
    [`/api/episodes/${EP}/regenerate`, "POST"],
    ["/api/limits", "POST"],
  ]) {
    assert.equal(isCreatorPath(path, method, "application/json"), false, `${method} ${path}`);
  }
  const member = { scope: "read_write", role: "member", ownerApproved: false };
  assert.equal(bearerRequestAllowed({ ...member, method: "POST", pathname: "/api/shows/spec" }), true);
  assert.equal(bearerRequestAllowed({ ...member, scope: "read_only", method: "POST", pathname: "/api/shows/spec" }), false);
  assert.equal(bearerRequestAllowed({ ...member, method: "POST", pathname: `/api/episodes/${EP}/audio`, contentType: "application/json" }), true);
  assert.equal(bearerRequestAllowed({ ...member, method: "POST", pathname: `/api/episodes/${EP}/audio`, contentType: "audio/mpeg" }), false);
});

test("the free show cap counts only non-owners", async () => {
  const { checkShowCreation, DEFAULT_SHOW_LIMIT } = await import("../lib/limits.ts");
  const db = (n, value = null) => fakeSql([[/app_settings/, value == null ? [] : [{ value }]], [/count\(\*\)/, [{ n }]]]);
  assert.equal((await checkShowCreation(db(99), { userId: "o", isOwner: true })).allowed, true);
  assert.equal((await checkShowCreation(db(DEFAULT_SHOW_LIMIT - 1), { userId: "u", isOwner: false })).allowed, true);
  const full = await checkShowCreation(db(DEFAULT_SHOW_LIMIT), { userId: "u", isOwner: false });
  assert.equal(full.allowed, false);
  assert.equal(full.limit, "shows");
  assert.equal((await checkShowCreation(db(5, "10"), { userId: "u", isOwner: false })).allowed, true);
  assert.equal((await checkShowCreation(db(0, "0"), { userId: "u", isOwner: false })).allowed, false);
});

function generateRoute({ caller = MEMBER, canManage = true, sql, decision = { allowed: true, unlimited: false } }) {
  const enqueued = [];
  const mod = load("app/api/shows/[id]/generate/route.ts", {
    ...require("./helpers/memberships-off.cjs"),
    "@/lib/require-caller": {
      requireCaller: async () => caller ?? require("next/server").NextResponse.json({ error: "Please sign in first." }, { status: 401 }),
    },
    "@/lib/db": { sql },
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/errors": { friendlyGenerateError: () => ({ message: "x", status: 500 }), sanitizeError: () => "x" },
    "@/lib/limits": { checkGeneration: async () => decision },
    "@/lib/run-job": { runJob: async () => {} },
    "@/lib/jobs": { enqueueJob: async (job) => { enqueued.push(job); } },
    "@/lib/show-access": { callerCanManageShow: async () => canManage },
    "@/lib/auth": { runsShows: (c) => (c.role === "owner" && c.ownerApproved === true) || c.role === "staff" },
  });
  return { mod, enqueued };
}
const params = (id) => ({ params: Promise.resolve({ id }) });

test("generate: members only for their own shows, one run at a time, capped per day", async () => {
  const req = () => new Request(`https://x/api/shows/${SHOW}/generate`, { method: "POST" });

  let sql = fakeSql([]);
  let { mod, enqueued } = generateRoute({ canManage: false, sql });
  assert.equal((await mod.POST(req(), params(SHOW))).status, 404);
  assert.equal(enqueued.length, 0);

  sql = fakeSql([[/status in \('running', 'queued'\)/, [{ id: RUN }]]]);
  ({ mod, enqueued } = generateRoute({ sql }));
  let res = await mod.POST(req(), params(SHOW));
  assert.equal(res.status, 202);
  assert.deepEqual(await res.json(), { runId: RUN, already: true });
  assert.equal(enqueued.length, 0);

  sql = fakeSql([]);
  ({ mod } = generateRoute({ sql, decision: { allowed: false, reason: "You've made today's 5 episodes.", limit: "episodes" } }));
  assert.equal((await mod.POST(req(), params(SHOW))).status, 429);

  sql = fakeSql([[/insert into runs/, [{ id: RUN }]]]);
  ({ mod, enqueued } = generateRoute({ sql }));
  res = await mod.POST(req(), params(SHOW));
  assert.equal(res.status, 202);
  assert.equal((await res.json()).runId, RUN);
  assert.equal(enqueued[0].runId, RUN);
  assert.equal(enqueued[0].args[1], "external");
  // The server makes the audio too, so a locked phone can't leave a script with no audio.
  assert.equal(enqueued[0].finishAudio, true);

  // App and website at the same moment: both pass the first check, but the
  // single-statement claim lets only one insert; the other gets its run back.
  sql = fakeSql([[/insert into runs/, []], [/select id from runs/, (v) => (sql.calls.some((c) => /insert into runs/.test(c.text)) ? [{ id: RUN }] : [])]]);
  ({ mod, enqueued } = generateRoute({ sql }));
  res = await mod.POST(req(), params(SHOW));
  assert.equal(res.status, 202);
  assert.deepEqual(await res.json(), { runId: RUN, already: true });
  assert.equal(enqueued.length, 0);
  assert.match(sql.calls.find((c) => /insert into runs/.test(c.text)).text, /where not exists/);

  ({ mod } = generateRoute({ caller: null, sql: fakeSql([]) }));
  assert.equal((await mod.POST(req(), params(SHOW))).status, 401);
});

function cancelRoute(sql, caller = MEMBER, dropped = []) {
  return load("app/api/runs/[id]/cancel/route.ts", {
    "@/lib/storage": { getStorage: () => ({ deletePieces: async (id) => void dropped.push(id) }) },
    "@/lib/db": { sql },
    "@/lib/auth": { runsShows: (c) => (c.role === "owner" && c.ownerApproved === true) || c.role === "staff" },
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/require-caller": {
      requireCaller: async () => caller ?? require("next/server").NextResponse.json({ error: "Please sign in first." }, { status: 401 }),
    },
  });
}

test("cancel stops a running run, removes its draft, and never touches other people's runs", async () => {
  const req = () => new Request(`https://x/api/runs/${RUN}/cancel`, { method: "POST" });

  let sql = fakeSql([[/update runs set status = 'cancelled'/, [{ episode_id: EP }]]]);
  const dropped = [];
  let res = await cancelRoute(sql, MEMBER, dropped).POST(req(), params(RUN));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "cancelled", cancelled: true });
  const update = sql.calls[0];
  assert.match(update.text, /s\.user_id = \?/);
  assert.ok(update.values.includes("user-1"));
  assert.deepEqual(dropped, [RUN], "its finished pieces go too");
  assert.ok(sql.calls.some((c) => /delete from episodes where id = \? and status = 'draft'/.test(c.text) && c.values[0] === EP));

  // Someone else's run: no update matched and no row visible -> 404.
  sql = fakeSql([]);
  res = await cancelRoute(sql).POST(req(), params(RUN));
  assert.equal(res.status, 404);
  assert.ok(!sql.calls.some((c) => /delete/.test(c.text)));

  // Already finished: reported, nothing deleted.
  sql = fakeSql([[/select r\.status/, [{ status: "done" }]]]);
  res = await cancelRoute(sql).POST(req(), params(RUN));
  assert.deepEqual(await res.json(), { status: "done", cancelled: false });

  assert.equal((await cancelRoute(fakeSql([]), null).POST(req(), params(RUN))).status, 401);
});

test("making audio checks the episode belongs to the caller before any work", async () => {
  let worked = 0;
  const mod = (caller, sql) =>
    load("app/api/episodes/[id]/audio/route.ts", {
      "@/lib/script-review": { scriptReview: async () => "passed" },
      "@/lib/plays": { recordPlay: async () => {}, startsPlayback: () => false },
      "@/auth": { auth: async () => null },
      "@/lib/current-user": { currentCaller: async () => caller },
      "@/lib/auth": { runsShows: (c) => (c.role === "owner" && c.ownerApproved === true) || c.role === "staff" },
      "@/lib/require-caller": {
        requireCaller: async () => caller ?? require("next/server").NextResponse.json({ error: "Please sign in first." }, { status: 401 }),
      },
      "@/lib/db": { sql },
      "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
      "@/lib/recording-length": require("./helpers/recording-length.cjs"),
      "@/lib/storage": { getStorage: () => ({}) },
      "@/lib/errors": { sanitizeError: () => "x" },
      "@/lib/clone-render": { startCloneRender: async () => { worked++; return true; } },
      "@/lib/mp3": (() => {
        const e = {};
        new Function(
          "require",
          "exports",
          ts.transpileModule(readFileSync("lib/mp3.ts", "utf8"), {
            compilerOptions: { module: ts.ModuleKind.CommonJS },
          }).outputText,
        )(() => {
          throw new Error("mp3.ts takes no imports");
        }, e);
        return e;
      })(),
    });
  const req = () =>
    new Request(`https://x/api/episodes/${EP}/audio`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ runId: RUN }),
    });
  let sql = fakeSql([]);
  let res = await mod(MEMBER, sql).POST(req(), params(EP));
  assert.equal(res.status, 409);
  assert.equal(worked, 0);
  assert.equal(sql.calls.length, 1);
  assert.equal((await mod(null, fakeSql([])).POST(req(), params(EP))).status, 401);

  sql = fakeSql([
    [/select 1 as ok/, [{ ok: 1 }]],
    [/select r\.status as run_status/, [{ run_status: "running", episode_status: "draft" }]],
  ]);
  res = await mod(MEMBER, sql).POST(req(), params(EP));
  assert.equal(res.status, 202);
  assert.equal(worked, 1);
});

test("a recording that stopped starts again when someone asks, not because a page is polling", async () => {
  let started = 0;
  const mod = load("app/api/episodes/[id]/audio/route.ts", {
    "@/auth": { auth: async () => null },
    "@/lib/current-user": { currentCaller: async () => MEMBER },
    "@/lib/auth": { runsShows: () => false },
    "@/lib/require-caller": { requireCaller: async () => MEMBER },
    "@/lib/db": {
      sql: fakeSql([
        [/select 1 as ok/, [{ ok: 1 }]],
        [/select r\.status as run_status/, [{ run_status: "failed", episode_status: "draft" }]],
      ]),
    },
    "@/lib/neon-plug": require("./helpers/neon-plug.cjs"),
    "@/lib/recording-length": require("./helpers/recording-length.cjs"),
    "@/lib/storage": { getStorage: () => ({}) },
    "@/lib/errors": { sanitizeError: () => "x" },
    "@/lib/clone-render": { startCloneRender: async () => { started++; return true; } },
    "@/lib/mp3": { checkAudioUpload: () => ({ error: "not audio" }), safeAudioContentType: (t) => t },
    "@/lib/script-review": { scriptReview: async () => "passed" },
    "@/lib/plays": { recordPlay: async () => {}, startsPlayback: () => false },
  });
  const post = (body) =>
    mod.POST(
      new Request(`https://x/api/episodes/${EP}/audio`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ runId: RUN, ...body }),
      }),
      params(EP),
    );
  const polled = await post({});
  assert.equal(polled.status, 502);
  assert.match((await polled.json()).error, /Make audio/);
  assert.equal(started, 0);
  assert.equal((await post({ resume: true })).status, 202);
  assert.equal(started, 1);
});
