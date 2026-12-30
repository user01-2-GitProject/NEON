const { test } = require("node:test");
const assert = require("node:assert/strict");

// A tiny fake db: answers selects from `state`, records every statement.
function fakeDb(state) {
  const calls = [];
  const db = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    if (/select image_url from shows/.test(text)) return state.shows[values[0]] ? [{ image_url: state.shows[values[0]].image_url }] : [];
    if (/update shows set image_url = null/.test(text)) { state.shows[values[0]].image_url = null; return []; }
    if (/update shows set image_url = \?/.test(text)) { state.shows[values[1]].image_url = values[0]; return []; }
    if (/insert into moderation_actions/.test(text)) { state.log.push({ actor: values[0], action: values[1], type: values[2], id: values[3], prior: values[5] }); return []; }
    if (/select prior from moderation_actions/.test(text)) {
      const hit = [...state.log].reverse().find((l) => l.type === values[0] && l.id === values[1] && l.action === "hide");
      return hit ? [{ prior: hit.prior }] : [];
    }
    return [];
  };
  return { db, calls };
}

test("hiding a cover removes it, logs what it was, and restore puts it back", async () => {
  const { hide, restore } = await import("../lib/staff-moderation.ts");
  const state = { shows: { s1: { image_url: "/covers/bad.jpg" } }, log: [] };
  const { db } = fakeDb(state);
  assert.equal(await hide(db, "rock", "cover", "s1", "explicit cover"), true);
  assert.equal(state.shows.s1.image_url, null);
  assert.equal(JSON.parse(state.log[0].prior).image_url, "/covers/bad.jpg");
  assert.equal(await restore(db, "rock", "cover", "s1", "Jimmy overruled"), true);
  assert.equal(state.shows.s1.image_url, "/covers/bad.jpg");
  assert.deepEqual(state.log.map((l) => l.action), ["hide", "restore"]);
});

test("hide of a missing target and restore of something never hidden both refuse", async () => {
  const { hide, restore } = await import("../lib/staff-moderation.ts");
  const { db } = fakeDb({ shows: {}, log: [] });
  assert.equal(await hide(db, "rock", "cover", "nope", "x"), false);
  assert.equal(await restore(db, "rock", "cover", "nope", "x"), false);
});

test("the queue and new-user lists never select emails", async () => {
  const { moderationQueue, newUsers } = await import("../lib/staff-moderation.ts");
  const { db, calls } = fakeDb({ shows: {}, log: [] });
  await moderationQueue(db, "2026-12-01T00:00:00Z");
  await newUsers(db, "2026-12-01T00:00:00Z");
  for (const c of calls) assert.doesNotMatch(c.text, /\bemail\b/);
});

test("staff keys may moderate; members may not", async () => {
  const { bearerRequestAllowed } = await import("../lib/api-tokens.ts");
  const ask = (role, path) => bearerRequestAllowed({ scope: "read_write", role, ownerApproved: false, method: "POST", pathname: path });
  assert.equal(ask("staff", "/api/staff/moderation/hide"), true);
  assert.equal(ask("staff", "/api/staff/moderation/restore"), true);
  assert.equal(ask("staff", "/api/staff/moderation/mute"), true);
  assert.equal(ask("member", "/api/staff/moderation/hide"), false);
});

test("range picks a since time, defaulting to 7 days", async () => {
  const { sinceFrom } = await import("../lib/staff-moderation.ts");
  const now = Date.parse("2026-12-21T12:00:00Z");
  assert.equal(sinceFrom("1d", now), "2026-12-20T12:00:00.000Z");
  assert.equal(sinceFrom(null, now), "2026-12-14T12:00:00.000Z");
});

test("the log row is written before the change it records", async () => {
  const { hide } = await import("../lib/staff-moderation.ts");
  const state = { shows: { s1: { image_url: "/c.jpg" } }, log: [] };
  const { db, calls } = fakeDb(state);
  await hide(db, "rock", "cover", "s1", "x");
  const logAt = calls.findIndex((c) => /insert into moderation_actions/.test(c.text));
  const changeAt = calls.findIndex((c) => /update shows set image_url = null/.test(c.text));
  assert.ok(logAt > -1 && logAt < changeAt);
});

test("hiding twice keeps the original cover for restore", async () => {
  const { hide, restore } = await import("../lib/staff-moderation.ts");
  const state = { shows: { s1: { image_url: "/orig.jpg" } }, log: [] };
  const { db } = fakeDb(state);
  await hide(db, "rock", "cover", "s1", "a");
  await hide(db, "rock", "cover", "s1", "b");
  await restore(db, "rock", "cover", "s1", "c");
  assert.equal(state.shows.s1.image_url, "/orig.jpg");
});

test("with a real db the record and the change go in one transaction", async () => {
  const { hide } = await import("../lib/staff-moderation.ts");
  const batches = [];
  const db = async () => [{ image_url: "/c.jpg" }];
  db.transaction = async (cb) => { batches.push(cb((s, ...v) => s.join("?"))); return []; };
  await hide(db, "rock", "cover", "s1", "x");
  assert.equal(batches.length, 1);
  assert.match(batches[0][0], /insert into moderation_actions/);
  assert.match(batches[0][1], /update shows set image_url = null/);
});

test("the queue shows every member cover, a new cover on an old show too, and each kind can be hidden and restored", async () => {
  const { sql, useDriver } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { hide, restore, moderationQueue } = await import("../lib/staff-moderation.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role) values ('m', 'm@example.com', 'member')`;
  await sql`insert into shows (id, user_id, title, image_url, default_episode_art_url, created_at)
    values ('old', 'm', 'Old', '/art/old?u=1', '/art/old?episode=2', '2026-01-01T00:00:00.000Z'), ('quiet', 'm', 'Quiet', null, null, '2026-01-01T00:00:00.000Z')`;
  await sql`insert into show_artwork (show_id, content_type, data, updated_at) values ('old', 'image/png', ${Buffer.from("x")}, '2026-12-20T00:00:00.000Z')`;
  await sql`insert into episodes (id, show_id, title, script, status, image_url, created_at) values ('e', 'old', 'Ep', 'Hi', 'published', '/episode-art/e?v=3', '2026-12-20T00:00:00.000Z')`;

  const { items } = await moderationQueue(sql, "2026-12-19T00:00:00.000Z");
  const show = items.find((i) => i.type === "show");
  assert.deepEqual(items.filter((i) => i.type === "show").map((i) => i.id), ["old"]);
  assert.equal(show.default_episode_cover_url, "/art/old?episode=2");
  assert.ok(show.reasons.includes("new cover"));
  assert.equal(items.find((i) => i.type === "episode").image_url, "/episode-art/e?v=3");

  const urls = async () => (await sql`select s.image_url as a, s.default_episode_art_url as b, e.image_url as c from shows s join episodes e on e.show_id = s.id`)[0];
  const before = { ...(await urls()) };
  for (const [type, id, col] of [["cover", "old", "a"], ["default_episode_cover", "old", "b"], ["episode_cover", "e", "c"]]) {
    assert.equal(await hide(sql, "rock", type, id, "test"), true);
    assert.deepEqual({ ...(await urls()) }, { ...before, [col]: null });
    assert.equal(await restore(sql, "rock", type, id, "test"), true);
    assert.deepEqual({ ...(await urls()) }, before);
  }
});

test("a hidden cover stops being served until it is restored or replaced", async () => {
  const { sql, useDriver } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  const { hide, restore } = await import("../lib/staff-moderation.ts");
  const ts = require("typescript");
  useDriver(createSqliteClient(":memory:"));
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  await sql`insert into users (id, email) values ('m', 'm@example.com')`;
  await sql`insert into shows (id, user_id, title, image_url) values (${id}, 'm', 'Old', ${`/art/${id}?u=1`})`;
  await sql`insert into show_artwork (show_id, content_type, data, updated_at) values (${id}, 'image/png', ${Buffer.from("picture")}, '2026-12-20T00:00:00.000Z')`;
  const compiled = ts.transpileModule(require("node:fs").readFileSync("app/art/[id]/route.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const route = {};
  const modules = {
    "next/og": { ImageResponse: class extends Response { constructor() { super("starter"); } } },
    "@/lib/db": { sql },
    "@/lib/storage": {},
    "@/lib/episode-art": {},
    "@/lib/cover": require("../lib/cover.ts"),
    "@/lib/uploaded-cover": require("../lib/uploaded-cover.ts"),
  };
  new Function("require", "exports", compiled)((name) => modules[name] ?? require(name), route);
  const served = async () => (await route.GET(new Request(`https://x/art/${id}`), { params: Promise.resolve({ id }) })).text();
  assert.equal(await served(), "picture");
  await hide(sql, "rock", "cover", id, "bad");
  assert.equal(await served(), "starter");
  await restore(sql, "rock", "cover", id, "fine");
  assert.equal(await served(), "picture");
  await hide(sql, "rock", "cover", id, "bad");
  await sql`update show_artwork set data = ${Buffer.from("new one")}, updated_at = '2099-01-01T00:00:00.000Z' where show_id = ${id}`;
  assert.equal(await served(), "new one");
});
