// Dated covers: each new 5W episode gets its show's episode art with the air
// date on it. Run against real SQLite (the same engine as D1) with the site's
// own migrations, so the "who is waiting" question itself is what's tested.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");

const USA = "77ca5686-7334-4202-bacd-028cd40be353";
const GLOBAL = "1136dc44-f883-4254-bd4f-e4c866ef88a9";
const OTHER = "11111111-1111-4111-8111-111111111111";
const ep = (n) => `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`;
const hoursFromNow = (h) => new Date(Date.now() + h * 3_600_000).toISOString();

async function database() {
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { useDriver, sql } = await import("../lib/db.ts");
  useDriver(createSqliteClient(":memory:"));
  for (const [id, title] of [[USA, "5W USA"], [GLOBAL, "5W Global"], [OTHER, "5W News - Global Edition"]]) {
    await sql`insert into shows (id, title, timezone) values (${id}, ${title}, 'America/Detroit')`;
  }
  const add = (n, show, row) => sql`
    insert into episodes (id, show_id, title, status, audio_url, scheduled_for, published_at, image_url)
    values (${ep(n)}, ${show}, ${"Episode " + n}, ${row.status}, ${row.audio === false ? null : "/a.mp3"},
      ${row.scheduled ?? null}, ${row.published ?? null}, ${row.image ?? null})`;
  return { sql, add };
}

function store() {
  const saved = new Map();
  return { saved, putEpisodeArt: async (id, bytes, type) => void saved.set(id, { bytes, type }), deleteEpisodeArt: async (id) => void saved.delete(id) };
}

const image = async (sql, n) => (await sql`select image_url from episodes where id = ${ep(n)}`)[0].image_url;

test("the date on the cover is the day it airs where the show is made", async () => {
  const { coverDate } = await import("../lib/dated-cover.ts");
  assert.equal(coverDate("2026-12-27T22:00:00.000Z", "America/Detroit"), "DECEMBER 27, 2026");
  // After midnight in London, still the evening before in Detroit.
  assert.equal(coverDate("2027-01-01T03:30:00.000Z", "America/Detroit"), "DECEMBER 31, 2026");
});

test("episodes waiting for their slot or just out get a cover; everything else is left alone", async () => {
  const { sql, add } = await database();
  const { stampDatedCovers } = await import("../lib/dated-cover-draw.ts");
  const { episodeArtwork } = await import("../lib/episode-art.ts");
  const own = `/episode-art/${ep(3)}?u=${"a".repeat(32)}`;
  await add(1, USA, { status: "scheduled", scheduled: "2099-07-04T21:00:00.000Z" });
  await add(2, GLOBAL, { status: "published", published: hoursFromNow(-1) });
  await add(3, USA, { status: "published", published: hoursFromNow(-1), image: own });
  await add(4, USA, { status: "draft", scheduled: hoursFromNow(1) });
  await add(5, USA, { status: "published", published: hoursFromNow(-30) });
  await add(6, OTHER, { status: "published", published: hoursFromNow(-1) });
  await add(7, USA, { status: "published", published: hoursFromNow(-1), audio: false });

  const asked = [];
  const storage = store();
  const draw = async (cover, text) => (asked.push([cover.template, text]), Buffer.from(text));
  const result = await stampDatedCovers(sql, storage, draw);
  assert.deepEqual(result.stamped.sort(), [ep(1), ep(2)]);
  assert.deepEqual(result.failed, []);
  assert.ok(asked.some(([t, d]) => t === "/dated-covers/5w-usa.jpg" && d === "JULY 4, 2099"));
  assert.ok(asked.some(([t]) => t === "/dated-covers/5w-global.jpg"));

  // The link works everywhere episode art is shown, and points at the saved picture.
  const url = await image(sql, 1);
  assert.equal(episodeArtwork({ id: ep(1), image_url: url }), url);
  assert.equal(storage.saved.get(url.slice(-32)).bytes.toString(), "JULY 4, 2099");
  assert.equal(await image(sql, 3), own, "an uploaded picture is never replaced");
  for (const n of [4, 5, 6, 7]) assert.equal(await image(sql, n), null, `episode ${n} is left alone`);

  // Once stamped, nothing is waiting any more.
  assert.deepEqual(await stampDatedCovers(sql, storage, draw), { stamped: [], failed: [] });
  assert.equal(storage.saved.size, 2);
});

test("a cover that fails doesn't stop the others and is tried again", async () => {
  const { sql, add } = await database();
  const { stampDatedCovers } = await import("../lib/dated-cover-draw.ts");
  await add(1, USA, { status: "published", published: hoursFromNow(-2) });
  await add(2, GLOBAL, { status: "published", published: hoursFromNow(-1) });
  const storage = store();
  const flaky = async (cover) => {
    if (cover.template.includes("usa")) throw new Error("no picture");
    return Buffer.from("ok");
  };
  assert.deepEqual(await stampDatedCovers(sql, storage, flaky), { stamped: [ep(2)], failed: [ep(1)] });
  assert.equal(await image(sql, 1), null);
  assert.deepEqual(await stampDatedCovers(sql, storage, async () => Buffer.from("ok")), { stamped: [ep(1)], failed: [] });
});

test("a picture uploaded while the cover was being drawn wins", async () => {
  const { sql, add } = await database();
  const { stampDatedCovers } = await import("../lib/dated-cover-draw.ts");
  await add(1, USA, { status: "published", published: hoursFromNow(-1) });
  const storage = store();
  const theirs = `/episode-art/${ep(1)}?u=${"b".repeat(32)}`;
  const result = await stampDatedCovers(sql, storage, async () => {
    await sql`update episodes set image_url = ${theirs} where id = ${ep(1)}`;
    return Buffer.from("ok");
  });
  assert.deepEqual(result, { stamped: [], failed: [] });
  assert.equal(await image(sql, 1), theirs);
  assert.equal(storage.saved.size, 0, "the unused picture isn't kept");
});

test("each template exists, and the longest date fits in its space on an Apple-size cover", async () => {
  const { DATED_COVERS } = await import("../lib/dated-cover.ts");
  const { drawDatedCover } = await import("../lib/dated-cover-draw.ts");
  const { checkCover } = await import("../lib/cover-upload.ts");
  const { toRgba } = await import("../lib/cover-generate.ts");
  for (const cover of Object.values(DATED_COVERS)) {
    assert.ok(existsSync(`public${cover.template}`), cover.template);
    const blank = toRgba(readFileSync(`public${cover.template}`));
    const jpg = await drawDatedCover(cover, "SEPTEMBER 30, 2028");
    assert.deepEqual(checkCover(jpg), { contentType: "image/jpeg" });
    const drawn = toRgba(jpg);
    let left = blank.width, right = 0;
    for (let y = cover.y - 60; y < cover.y + 60; y++) {
      for (let x = 0; x < blank.width; x++) {
        const p = (y * blank.width + x) * 4;
        // Cream letters on the navy space; the threshold ignores JPG noise.
        if (drawn.data[p] - blank.data[p] > 120) { left = Math.min(left, x); right = Math.max(right, x); }
      }
    }
    assert.ok(right - left > 450, `the date was drawn on ${cover.template}`);
    assert.ok(left > cover.x - cover.width / 2 + 5 && right < cover.x + cover.width / 2 - 5, `the date fits on ${cover.template} (${left} to ${right})`);
    assert.ok(Math.abs((left + right) / 2 - cover.x) < 12, "centered");
  }
});

test("the one-minute cron stamps covers right after it releases episodes, only when one is waiting", async () => {
  const ts = require("typescript");
  const js = ts.transpileModule(readFileSync("worker.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const calls = [];
  let waiting = [];
  let inLine = [];
  let status = 200;
  const worker = {};
  const imports = {
    "./.open-next/worker.js": { default: { fetch: async (req) => (calls.push(`${req.method} ${new URL(req.url).pathname} ${req.headers.get("authorization")}`), new Response("x", { status })) } },
    "@cloudflare/containers": { Container: class {} },
    "@sentry/cloudflare": { withSentry: (_, app) => app, captureException: (err) => calls.push(`reported: ${err.message}`) },
    "./lib/episode-art": {},
    "./lib/publish-due": { PUBLISH_DUE_SQL: "publish" },
    "./lib/dated-cover": { DATED_COVERS_DUE_SQL: "covers" },
    "./lib/free-queue-due": { FREE_QUEUE_DUE_SQL: "line" },
    "./lib/machine-jobs-due": { MACHINE_JOBS_DUE_SQL: "machines" },
    "./lib/checkout-check-due": { CHECKOUT_CHECK_DUE_SQL: "checkout" },
    "./lib/live-due": { LIVE_END_DUE_SQL: "live-end", LIVE_START_DUE_SQL: "live-start" },
  };
  new Function("require", "exports", js)((name) => imports[name], worker);
  const env = { CRON_SECRET: "s", DB: { prepare: (q) => ({ all: async () => (calls.push(q), { results: q === "covers" ? waiting : q === "line" ? inLine : [] }) }) } };
  const tick = (minute) => worker.default.scheduled({ cron: "* * * * *", scheduledTime: Date.UTC(2026, 11, 27, 22, minute) }, env, {});

  await tick(0);
  assert.deepEqual(calls.splice(0), ["publish", "live-end", "live-start", "line", "machines", "checkout", "covers"], "nothing waiting, nothing drawn");
  waiting = [{ id: "x" }];
  await tick(0);
  assert.deepEqual(calls.splice(0), ["publish", "live-end", "live-start", "line", "machines", "checkout", "covers", "POST /api/cron/dated-covers Bearer s"]);
  status = 500;
  await tick(1); // quiet: tried again next minute
  await assert.rejects(tick(0), /dated covers failed/); // reported on the hour

  // Members' episodes in line: looked at every minute, and trouble there never
  // holds up the covers.
  [waiting, inLine] = [[], [{ due: 1 }]];
  calls.splice(0);
  await tick(0);
  assert.deepEqual(calls.splice(0), ["publish", "live-end", "live-start", "line", "POST /api/cron/free-queue Bearer s", "reported: 500 x", "machines", "checkout", "covers"]);
});

test("the cover route needs the cron secret", async () => {
  const source = readFileSync("app/api/cron/dated-covers/route.ts", "utf8");
  assert.match(source, /Bearer \$\{secret\}/);
  assert.match(source, /status: 401/);
});
