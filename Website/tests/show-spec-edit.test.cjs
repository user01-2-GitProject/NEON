const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const specLib = require("../lib/show-spec.ts");
const EXAMPLE = readFileSync("templates/show.example.md", "utf8");
const parsed = specLib.parseShowMd(EXAMPLE).spec;

function storedShow(spec) {
  const f = specLib.specToShowFields(spec);
  return { id: "show-1", ...f };
}
const storedProns = (spec) => spec.pronunciations.map((p) => ({ term: p.term, say_as: p.say_as, match_mode: p.match }));

// The route's GET now gates on the caller (see lib/show-access.ts). The
// harness injects the real gate and a stubbed caller: an approved owner by
// default, so the export tests exercise the allow path.
const ownerCaller = {
  userId: "user-1",
  email: "owner@example.com",
  role: "owner",
  ownerApproved: true,
  tokenId: null,
  tokenLabel: null,
};
const memberCaller = { ...ownerCaller, userId: "user-2", email: "member@example.com", role: "member", ownerApproved: false };

function route(sql, caller = ownerCaller) {
  const compiled = ts.transpileModule(readFileSync("app/api/shows/[id]/spec/route.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const modules = {
    ...require("./helpers/memberships-off.cjs"),
    "next/server": require("next/server"),
    "@/lib/db": { sql },
    "@/lib/show-spec": specLib,
    "@/lib/moderation": { moderate: async () => ({ ok: true }) },
    "@/lib/research": require("../lib/research.ts"),
    "@/lib/cadence": require("../lib/cadence.ts"),
    "@/auth": { auth: async () => null },
    "@/lib/current-user": { currentCaller: async () => caller },
    "@/lib/show-access": require("../lib/show-access.ts"),
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (!(name in modules)) throw new Error(`unexpected import ${name}`);
    return modules[name];
  }, exports);
  return exports;
}

function fakeSql(respond) {
  const calls = [];
  const fn = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    return respond(text, values);
  };
  fn.calls = calls;
  fn.transaction = async (cb) => { const out = []; for (const q of cb((s, ...v) => ({ s, v }))) out.push(await fn(q.s, ...q.v)); return out; };
  return fn;
}

const ctx = { params: Promise.resolve({ id: "show-1" }) };
const put = (body) =>
  new Request("https://app.test/api/shows/show-1/spec", {
    method: "PUT",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

test("showToSpec inverts specToShowFields for stored fields", () => {
  const back = specLib.showToSpec(storedShow(parsed), storedProns(parsed));
  const expected = { ...parsed, category: "", language: "en-us", explicit: false, tags: [] };
  assert.deepEqual(back, expected);
});

test("two hosts and a missing host line both survive export", () => {
  const two = { ...parsed, hosts: [{ name: "Iggy", voice: "v1" }, { name: "Matt", voice: "" }] };
  assert.deepEqual(specLib.showToSpec(storedShow(two), []).hosts, two.hosts);
  const none = specLib.showToSpec(
    { ...storedShow(parsed), style_guide: "## Voice & style\nCalm.", voice_id: null, hosts: [] },
    [],
  );
  assert.deepEqual(none.hosts, []);
  assert.equal(none.body, "## Voice & style\nCalm.");
});

test("GET exports a show.md download that re-imports cleanly", async () => {
  const db = fakeSql((text) => {
    if (text.includes("select 1 as ok")) return [];
    return text.includes("from shows") ? [storedShow(parsed)] : storedProns(parsed);
  });
  const res = await route(db).GET(new Request("https://app.test/api/shows/show-1/spec"), ctx);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition"), /attachment; filename="5-01-diamond-hands\.md"/);
  const md = await res.text();
  const again = specLib.parseShowMd(md);
  assert.deepEqual(again.errors, []);
  assert.equal(again.spec.body, parsed.body);

  const json = await route(db).GET(new Request("https://app.test/api/shows/show-1/spec?format=json"), ctx);
  assert.equal((await json.json()).spec.title, "5:01 Diamond Hands");
});

test("GET is 404 for an unknown show", async () => {
  const res = await route(fakeSql(() => [])).GET(new Request("https://app.test/x"), ctx);
  assert.equal(res.status, 404);
});

test("GET is 404 for a signed-in member who doesn't manage the show", async () => {
  // The show exists and the member is signed in — but the member neither
  // created it nor is an approved owner, so the gate answers 404.
  const db = fakeSql((text) => {
    if (text.includes("select 1 as ok")) return [];
    return text.includes("from shows") ? [storedShow(parsed)] : storedProns(parsed);
  });
  const res = await route(db, memberCaller).GET(new Request("https://app.test/api/shows/show-1/spec"), ctx);
  assert.equal(res.status, 404);
});

// The title-clash check finds nothing; every other query sees the stored show.
const TITLE_CHECK = /lower\(trim\(title\)\)/;
const savedDb = () => fakeSql((text) => (TITLE_CHECK.test(text) ? [] : [storedShow(parsed)]));

test("PUT updates the show, then swaps pronunciations in one batch", async () => {
  const db = savedDb();
  const res = await route(db).PUT(put({ markdown: EXAMPLE }), ctx);
  assert.equal(res.status, 200);
  assert.equal(db.calls.length, 5);
  assert.match(db.calls[0].text, /lower\(trim\(title\)\)/);
  // The current slot, so a weekly show keeps its weekday (lib/cadence.ts restartSlot).
  assert.match(db.calls[1].text, /select cadence, next_run_at, timezone from shows/);
  assert.match(db.calls[2].text, /update shows set/);
  assert.ok(db.calls[2].values.includes("show-1"));
  assert.match(db.calls[3].text, /delete from show_pronunciations where show_id = \?/);
  assert.match(db.calls[4].text, /insert into show_pronunciations/);
  assert.deepEqual(db.calls[4].values.at(-1), [
    { term: "FOMC", say_as: "F O M C", match_mode: "word" },
    { term: "0DTE", say_as: "zero D T E", match_mode: "word" },
  ]);
});

test("PUT via the form door writes the same values as the file door", async () => {
  const a = savedDb();
  const b = savedDb();
  await route(a).PUT(put({ markdown: EXAMPLE }), ctx);
  await route(b).PUT(put({ spec: JSON.parse(JSON.stringify(parsed)) }), ctx);
  assert.deepEqual(b.calls.map((c) => c.values), a.calls.map((c) => c.values));
});

test("PUT rejects bad input without writing, and 404s an unknown show", async () => {
  for (const body of [{ markdown: "nope" }, { spec: { title: "" } }, {}, "not json"]) {
    const db = fakeSql(() => []);
    const res = await route(db).PUT(put(body), ctx);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(db.calls.length, 0);
  }
  const big = await route(fakeSql(() => [])).PUT(put({ markdown: "x".repeat(specLib.MAX_SPEC_BYTES * 2) }), ctx);
  assert.equal(big.status, 413);
  const missing = await route(fakeSql(() => [])).PUT(put({ markdown: EXAMPLE }), ctx);
  assert.equal(missing.status, 404);
});

test("PUT lets a member edit their own show, and 404s anyone else's without writing", async () => {
  // callerCanManageShow looks the show up by owner; this member owns it.
  const mine = fakeSql((text) => (/select 1 as ok from shows/.test(text) ? [{ ok: 1 }] : /update shows set/.test(text) ? [{ id: "show-1" }] : []));
  const ok = await route(mine, memberCaller).PUT(put({ markdown: EXAMPLE }), ctx);
  assert.equal(ok.status, 200);
  assert.ok(mine.calls.some((c) => /update shows set/.test(c.text)));

  const theirs = fakeSql(() => []);
  const no = await route(theirs, memberCaller).PUT(put({ markdown: EXAMPLE }), ctx);
  assert.equal(no.status, 404);
  assert.ok(!theirs.calls.some((c) => /update shows/.test(c.text)));

  const signedOut = await route(fakeSql(() => []), null).PUT(put({ markdown: EXAMPLE }), ctx);
  assert.equal(signedOut.status, 401);
});

test("GET sends an ETag; PUT with a stale If-Match is refused and writes nothing", async () => {
  const db = fakeSql((text) => {
    if (text.includes("select 1 as ok")) return [];
    if (TITLE_CHECK.test(text)) return [];
    return text.includes("from shows") || text.includes("update shows") ? [storedShow(parsed)] : storedProns(parsed);
  });
  const got = await route(db).GET(new Request("https://app.test/api/shows/show-1/spec?format=json"), ctx);
  const etag = got.headers.get("etag");
  assert.match(etag, /^"[0-9a-f]{24}"$/);

  // Fresh copy, with the ETag weakened as Cloudflare does on compressed responses: the save goes through.
  const fresh = new Request("https://app.test/api/shows/show-1/spec", {
    method: "PUT",
    headers: { "If-Match": `W/${etag}` },
    body: JSON.stringify({ markdown: EXAMPLE }),
  });
  const ok = await route(db).PUT(fresh, ctx);
  assert.equal(ok.status, 200);
  assert.ok(ok.headers.get("etag"));

  // Stale copy (the show was changed in the app meanwhile): 412, no update.
  const stale = fakeSql((text) => {
    if (text.includes("from shows")) return [{ ...storedShow(parsed), title: "Renamed in the app" }];
    return storedProns(parsed);
  });
  const res = await route(stale).PUT(
    new Request("https://app.test/api/shows/show-1/spec", {
      method: "PUT",
      headers: { "If-Match": etag },
      body: JSON.stringify({ markdown: EXAMPLE }),
    }),
    ctx,
  );
  assert.equal(res.status, 412);
  const conflict = await res.json();
  assert.equal(conflict.conflict, true);
  // The saved setup and its fingerprint come back so the editor can merge.
  assert.equal(conflict.spec.title, "Renamed in the app");
  assert.match(conflict.etag, /^"[0-9a-f]{24}"$/);
  assert.ok(!stale.calls.some((c) => /update shows/.test(c.text)));
});

test("specEtag ignores pronunciation order", async () => {
  const flipped = { ...parsed, pronunciations: [...parsed.pronunciations].reverse() };
  assert.equal(await specLib.specEtag(parsed), await specLib.specEtag(flipped));
  assert.notEqual(await specLib.specEtag(parsed), await specLib.specEtag({ ...parsed, title: "Other" }));
});

test("PUT refuses to rename onto another of the person's shows", async () => {
  const db = fakeSql((text) => (TITLE_CHECK.test(text) ? [{ id: "show-2", title: "5:01 Diamond Hands" }] : [storedShow(parsed)]));
  const res = await route(db).PUT(put({ markdown: EXAMPLE }), ctx);
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.duplicate, true);
  assert.equal(body.show.id, "show-2");
  assert.ok(!db.calls.some((c) => /update shows/.test(c.text)));
});
