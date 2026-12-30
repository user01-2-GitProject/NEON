const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const specLib = require("../lib/show-spec.ts");
const EXAMPLE = readFileSync("templates/show.example.md", "utf8");

function recordingSql() {
  const calls = [];
  const fn = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    if (/lower\(trim\(title\)\)/.test(text)) return []; // no existing show with this title
    return [{ id: "show-1", title: values[1] }];
  };
  fn.calls = calls;
  fn.transaction = async (cb) => { const out = []; for (const q of cb((s, ...v) => ({ s, v }))) out.push(await fn(q.s, ...q.v)); return out; };
  return fn;
}

const MEMBER = { userId: "user-1", email: "m@example.com", role: "member", ownerApproved: false, tokenId: null, tokenLabel: null };

function route(sql, { caller = MEMBER, showCheck = async () => ({ allowed: true, unlimited: false }) } = {}) {
  const compiled = ts.transpileModule(readFileSync("app/api/shows/spec/route.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const modules = {
    ...require("./helpers/memberships-off.cjs"),
    "next/server": require("next/server"),
    "@/lib/db": { sql },
    "@/auth": { auth: async () => null },
    "@/lib/current-user": { currentCaller: async () => caller },
    "@/lib/limits": { checkShowCreation: showCheck },
    "@/lib/show-spec": specLib,
    "@/lib/moderation": { moderate: async () => ({ ok: true }) },
    "@/lib/research": require("../lib/research.ts"),
    "@/lib/cadence": require("../lib/cadence.ts"),
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (!(name in modules)) throw new Error(`unexpected import ${name}`);
    return modules[name];
  }, exports);
  return exports;
}

const post = (body) =>
  new Request("https://app.test/api/shows/spec", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

test("file door and form door write identical values", async () => {
  const fileDb = recordingSql();
  const fileRes = await route(fileDb).POST(post({ markdown: EXAMPLE }));
  assert.equal(fileRes.status, 201);

  const parsed = specLib.parseShowMd(EXAMPLE).spec;
  const formDb = recordingSql();
  const formRes = await route(formDb).POST(post({ spec: JSON.parse(JSON.stringify(parsed)) }));
  assert.equal(formRes.status, 201);

  // Title check, then the show and its lexicon.
  assert.equal(fileDb.calls.length, 3);
  assert.match(fileDb.calls[0].text, /lower\(trim\(title\)\)/);
  assert.deepEqual(fileDb.calls[0].values, ["user-1", "5:01 Diamond Hands"]);
  fileDb.calls.shift();
  formDb.calls.shift();
  const strip = (calls) => calls.map((c) => c.values.slice(1)); // first value is the new show id
  assert.deepEqual(strip(formDb.calls), strip(fileDb.calls));
  assert.match(fileDb.calls[0].text, /insert into shows/);
  assert.match(fileDb.calls[1].text, /insert into show_pronunciations/);
  const v = fileDb.calls[0].values;
  assert.equal(v[1], "user-1");
  assert.equal(v[2], "5:01 Diamond Hands");
  assert.ok(v[4].startsWith("Host: Iggy\n\n## Voice & style"), "style guide built from the body");
  assert.deepEqual(fileDb.calls[1].values.at(-1), [
    { term: "FOMC", say_as: "F O M C", match_mode: "word" },
    { term: "0DTE", say_as: "zero D T E", match_mode: "word" },
  ]);
});

test("invalid specs are rejected with every problem and nothing is written", async () => {
  for (const body of [
    { markdown: "no frontmatter" },
    { spec: { title: "", cadence: "hourly", target_minutes: "5" } },
    { spec: { title: "x", image_url: "javascript:alert(1)" } },
    { spec: { title: "x", pronunciations: [{ term: "a", say_as: "b", match: "regex" }] } },
    {},
    "not json",
  ]) {
    const db = recordingSql();
    const res = await route(db).POST(post(body));
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(db.calls.length, 0);
  }
  const res = await route(recordingSql()).POST(post({ spec: { title: "", cadence: "hourly" } }));
  const data = await res.json();
  assert.ok(data.errors.length >= 2);
});

test("oversized bodies are refused before parsing", async () => {
  const db = recordingSql();
  const res = await route(db).POST(post({ markdown: "x".repeat(specLib.MAX_SPEC_BYTES * 2 + 1) }));
  assert.equal(res.status, 413);
  assert.equal(db.calls.length, 0);
});

test("coerceShowSpec forces types and never trusts shapes", () => {
  const s = specLib.coerceShowSpec({
    title: 5,
    hosts: "Iggy",
    pronunciations: [null, { term: 1 }],
    tags: ["a", 2, " b "],
    explicit: "yes",
    target_minutes: "10",
  });
  assert.equal(s.title, "");
  assert.deepEqual(s.hosts, []);
  assert.deepEqual(s.pronunciations, [
    { term: "", say_as: "", match: "word" },
    { term: "", say_as: "", match: "word" },
  ]);
  assert.deepEqual(s.tags, ["a", "b"]);
  assert.equal(s.explicit, false);
  assert.ok(Number.isNaN(s.target_minutes));
  assert.ok(specLib.validateShowSpec(s).some((e) => e.includes("target_minutes")));
  assert.deepEqual(specLib.coerceShowSpec(null), specLib.emptyShowSpec());
});

test("signed-out callers get 401 and members over the free show cap get 403, with nothing written", async () => {
  const db = recordingSql();
  const out = await route(db, { caller: null }).POST(post({ markdown: EXAMPLE }));
  assert.equal(out.status, 401);
  const capped = await route(db, {
    showCheck: async () => ({ allowed: false, limit: "shows", reason: "Free accounts can have 3 shows. Delete one to make another." }),
  }).POST(post({ markdown: EXAMPLE }));
  assert.equal(capped.status, 403);
  assert.match((await capped.json()).error, /Free accounts can have 3 shows/);
  assert.equal(db.calls.length, 0);
});

test("a second show with the same title (any case/spacing) is refused and points at the first", async () => {
  const db = recordingSql();
  const existing = { id: "show-9", title: "5:01 Diamond Hands" };
  const dup = async (strings, ...values) => {
    const text = strings.join("?");
    db.calls.push({ text, values });
    return /lower\(trim\(title\)\)/.test(text) ? [existing] : [{ id: "x" }];
  };
  dup.calls = db.calls;
  dup.transaction = db.transaction;
  const res = await route(dup).POST(post({ markdown: EXAMPLE }));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.duplicate, true);
  assert.deepEqual(body.show, existing);
  assert.match(body.error, /already have a show called "5:01 Diamond Hands"/);
  assert.ok(!db.calls.some((c) => /insert into shows/.test(c.text)));
});

test("two identical creates at once: the unique index stops the second, which gets the first show back", async () => {
  let checks = 0;
  const calls = [];
  const fn = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    if (/lower\(trim\(title\)\)/.test(text)) return checks++ === 0 ? [] : [{ id: "show-1", title: "5:01 Diamond Hands" }];
    return [];
  };
  fn.transaction = async () => {
    throw new Error("D1_ERROR: UNIQUE constraint failed: index 'shows_user_title_uq': SQLITE_CONSTRAINT");
  };
  const res = await route(fn).POST(post({ markdown: EXAMPLE }));
  assert.equal(res.status, 409);
  assert.equal((await res.json()).show.id, "show-1");
});

test("the title index migration exists and matches the route's comparison", () => {
  const mig = readFileSync("db/d1/0004_one_show_per_title.sql", "utf8");
  assert.match(mig, /create unique index if not exists shows_user_title_uq\s+on shows \(user_id, lower\(trim\(title\)\)\)/);
});

test("News, History, and Tech start with the fact-check council enabled", async () => {
  const spec = specLib.parseShowMd(EXAMPLE).spec;
  for (const [category, enabled] of [["News", true], ["history", true], ["Tech", true], ["Fiction", false]]) {
    const sql = recordingSql();
    assert.equal((await route(sql).POST(post({ spec: { ...spec, category } }))).status, 201);
    const insert = sql.calls.find(({ text }) => text.includes("insert into shows"));
    assert.match(insert.text, /fact_check_council/);
    assert.equal(insert.values.at(-1), enabled);
  }
});
