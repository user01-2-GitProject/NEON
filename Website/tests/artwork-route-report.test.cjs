const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Load the artwork route with its collaborators mocked, the same way
// tests/episode-narrate-report.test.cjs loads the narrate route.
function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (name in modules) return modules[name];
    if (name.startsWith("node:")) return require(name);
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

const SHOW_ID = "11111111-1111-4111-8111-111111111111";
const MISSING_TABLE =
  "Cover uploads aren't switched on yet (the database needs one small update).";

function harness({ failStore = false, limited = false, role = "owner" } = {}) {
  const calls = { sanitize: [], queries: [], generated: [], stored: [] };
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    calls.queries.push(text);
    if (/from shows where id/.test(text)) return [{ id: SHOW_ID, title: "Booked and Cooked", description: "Dumb crimes", style_guide: null, hosts: [{ name: "Dana" }] }];
    if (/insert into show_artwork/.test(text)) {
      if (failStore) throw new Error('relation "show_artwork" does not exist');
      calls.stored.push(values[2]);
      return [];
    }
    if (/update shows set default_episode_art_url/.test(text)) return [];
    if (/update shows set image_url/.test(text)) return [];
    throw new Error(`unexpected query: ${text}`);
  };
  const modules = {
    "next/server": { NextResponse: { json: (data, init) => Response.json(data, init) } },
    "@/lib/db": { sql },
    "@/lib/storage": { getStorage: () => ({ putEpisodeArt: async (key) => calls.stored.push(key) }) },
    "@/auth": { auth: async () => null },
    "@/lib/current-user": { currentCaller: async () => ({ userId: "o", role, ownerApproved: role === "owner" }) },
    "@/lib/show-access": { callerCanManageShow: async () => true },
    "@/lib/errors": {
      sanitizeError: (err, context) => {
        calls.sanitize.push({ err, context });
        return "Something went wrong on our end. Try again in a minute.";
      },
    },
    "@/lib/cover-generate": {
      generateCover: async (show) => {
        calls.generated.push(show.title);
        return Buffer.from("generated-jpeg");
      },
    },
    "@/lib/rate-limit": {
      createLimiter: () => ({ hit: async () => ({ ok: !limited, retryAfterSeconds: 60 }) }),
      tooManyResponseInit: (s) => ({ status: 429, headers: { "Retry-After": String(s) } }),
    },
    "@/lib/cover-upload": {
      uploadedCoverPath: (id) => `/art/${id}?u=test`,
    },
    "@/lib/moderation": { moderate: async () => ({ ok: true }) },
    "@/lib/cover-fit": {
      fitCover: (bytes) => ({ bytes, contentType: "image/png", fitted: false }),
    },
  };
  return { route: load("app/api/shows/[id]/artwork/route.ts", modules).POST, calls };
}

const ctx = { params: Promise.resolve({ id: SHOW_ID }) };
const post = () => {
  const form = new FormData();
  form.append("file", new File([Buffer.from("fake-png")], "cover.png", { type: "image/png" }));
  return new Request(`https://app.test/api/shows/${SHOW_ID}/artwork`, { method: "POST", body: form });
};

test("a cover-store failure reports to sanitizeError (Sentry) and keeps the 503", async () => {
  const { route, calls } = harness({ failStore: true });
  const res = await route(post(), ctx);
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, MISSING_TABLE);
  // Without this call the failure would be console-only: the client gets a
  // friendly JSON error, which ShowArtworkForm surfaces without a Sentry capture.
  assert.deepEqual(
    calls.sanitize.map((c) => c.context),
    ["artwork store"],
  );
  assert.match(calls.sanitize[0].err.message, /show_artwork/);
  // Nothing was stored, so the show's image must not have been re-pointed.
  assert.ok(!calls.queries.some((q) => /update shows set image_url/.test(q)));
});

test("a successful upload stores the cover and reports nothing", async () => {
  const { route, calls } = harness();
  const res = await route(post(), ctx);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { image_url: `/art/${SHOW_ID}?u=test` });
  assert.deepEqual(calls.sanitize, []);
  assert.ok(calls.queries.some((q) => /update shows set image_url/.test(q)));
});

const generate = () =>
  new Request(`https://app.test/api/shows/${SHOW_ID}/artwork`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ generate: true }),
  });

test("Make a cover for me draws one from the show and stores it like an upload", async () => {
  const { route, calls } = harness();
  const res = await route(generate(), ctx);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { image_url: `/art/${SHOW_ID}?u=test` });
  assert.deepEqual(calls.generated, ["Booked and Cooked"]);
  assert.equal(Buffer.from(calls.stored[0]).toString(), "generated-jpeg");
});

test("members upload their own cover: drawing one with AI is for owners", async () => {
  const { route, calls } = harness({ role: "member" });
  assert.equal((await route(generate(), ctx)).status, 403);
  assert.deepEqual(calls.generated, []);
  assert.equal((await route(post(), ctx)).status, 200);
});

test("pressing it too often is refused before any paid call", async () => {
  const { route, calls } = harness({ limited: true });
  const res = await route(generate(), ctx);
  assert.equal(res.status, 429);
  assert.deepEqual(calls.generated, []);
});

test("saving a default episode cover leaves the show cover untouched", async () => {
  const { route, calls } = harness();
  const request = new Request(`${post().url}?episode=1`, { method: "POST", body: await post().formData() });
  const res = await route(request, ctx);
  assert.equal(res.status, 200);
  const { image_url } = await res.json();
  assert.ok(image_url.startsWith(`/art/${SHOW_ID}?episode=`));
  assert.deepEqual(calls.stored, [image_url.split("?episode=")[1]]);
  assert.ok(calls.queries.some(q => q.includes("set default_episode_art_url")));
  assert.ok(!calls.queries.some(q => q.includes("set image_url")));
});
