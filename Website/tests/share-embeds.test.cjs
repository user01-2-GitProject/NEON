const { test, before, mock } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { NextResponse } = require("next/server");

// Sharing and players on other websites (docs/SHARE-CONTRACT.md): only what is
// already public gets out, only players can be framed, and a take-down or a
// switched-off show is polite.

let caller = null;
mock.module("../lib/require-caller.ts", { namedExports: { requireCaller: async () => caller ?? NextResponse.json({ error: "Please sign in first." }, { status: 401 }) } });

const SHOW = "11111111-1111-4111-8111-111111111111";
const HIDDEN = "22222222-2222-4222-8222-222222222222";
const MAKER = "33333333-3333-4333-8333-333333333333";
const ep = (n) => `aaaaaaaa-aaaa-4aaa-8aaa-00000000000${n}`;
const [OLD, NEW, DRAFT, SCHEDULED, SECRET] = [1, 2, 3, 4, 5].map(ep);
const SITE = "https://needlesslyengineeredonlinenetwork.com";

let db, sql;
before(async () => {
  const { useDriver, sql: client } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  db = createSqliteClient(":memory:");
  useDriver(db);
  sql = client;
  await sql`insert into users (id, email) values (${MAKER}, 'maker@example.com')`;
  await sql`insert into shows (id, user_id, title, description, rss_token, is_active) values (${SHOW}, ${MAKER}, 'Tea </script> & "Toast"', 'Breakfast, *every* day.', 'feedtoken1', 1)`;
  await sql`insert into shows (id, user_id, title, rss_token, is_active) values (${HIDDEN}, ${MAKER}, 'Hush hush', 'feedtoken2', 0)`;
  const add = (id, show, title, status, at) => sql`
    insert into episodes (id, show_id, title, status, published_at, audio_url, duration_seconds, show_notes)
    values (${id}, ${show}, ${title}, ${status}, ${at}, ${`/api/episodes/${id}/audio`}, 600, '- A first line.
- A second line.')`;
  await add(OLD, SHOW, "Older one", "published", "2026-12-01T10:00:00.000Z");
  await add(NEW, SHOW, "Newest <b>one</b>", "published", "2026-12-02T10:00:00.000Z");
  await add(DRAFT, SHOW, "Unfinished draft", "draft", null);
  await add(SCHEDULED, SHOW, "Out tomorrow", "scheduled", null);
  await add(SECRET, HIDDEN, "Hidden episode", "published", "2026-12-02T10:00:00.000Z");
});

const req = (path, headers = {}) => new Request(`${SITE}${path}`, { headers: { host: "needlesslyengineeredonlinenetwork.com", ...headers } });
async function player(kind, id, query = "", headers) {
  const { GET } = await import("../app/embed/[kind]/[id]/route.ts");
  return GET(req(`/embed/${kind}/${id}${query}`, headers), { params: Promise.resolve({ kind, id }) });
}
const data = (html) => JSON.parse(html.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)[1]);

test("an episode plays, starts at a chosen moment, and links back to NEON", async () => {
  const res = await player("episode", NEW, "?t=83");
  assert.equal(res.status, 200);
  const html = await res.text();
  const d = data(html);
  assert.equal(d.start, 83);
  assert.equal(d.list[0].src, `/api/episodes/${NEW}/audio?feed=feedtoken1&src=embed`);
  assert.equal(d.list[0].note, "A first line.");
  assert.ok(html.includes(`href="${SITE}/episodes/${NEW}"`));
  assert.ok(html.includes(`href="${SITE}/shows/new"`));
  // Nothing is fetched until play, so showing a player never counts as a play.
  assert.match(html, /<audio id="audio" preload="none"><\/audio>/);
});

test("a show's player leads with its newest episode and lists only published ones", async () => {
  const d = data(await (await player("show", SHOW)).text());
  assert.deepEqual(d.list.map((e) => e.id), [NEW, OLD]);
  assert.equal(d.first, 0);
  const older = data(await (await player("show", SHOW, `?widget=corner&ep=${OLD}&t=40&resume=1`)).text());
  assert.deepEqual([older.first, older.start, older.resume, older.widget], [1, 40, true, "corner"]);
  // An episode that's gone: start the newest from its beginning, and don't play by itself.
  const gone = data(await (await player("show", SHOW, `?widget=corner&ep=${DRAFT}&t=40&resume=1`)).text());
  assert.deepEqual([gone.first, gone.start, gone.resume], [0, 0, false]);
});

test("drafts, scheduled episodes and hidden shows answer like ones that don't exist", async () => {
  const nothing = await (await player("episode", ep(9))).text();
  for (const id of [DRAFT, SCHEDULED, SECRET]) {
    const res = await player("episode", id);
    assert.equal(res.status, 404);
    assert.equal(await res.text(), nothing, id);
  }
  assert.equal(await (await player("show", HIDDEN)).text(), await (await player("show", ep(9))).text());
  const { GET: share } = await import("../app/api/share/route.ts");
  const { GET: oembed } = await import("../app/oembed/route.ts");
  const { GET: qr } = await import("../app/qr/[kind]/[id]/route.ts");
  const { GET: art } = await import("../app/share-art/[kind]/[id]/[file]/route.ts");
  for (const [kind, id] of [["episode", DRAFT], ["episode", SCHEDULED], ["episode", SECRET], ["show", HIDDEN]]) {
    const page = encodeURIComponent(`${SITE}/${kind}s/${id}`);
    const params = Promise.resolve({ kind, id, file: "card.jpg" });
    for (const res of [
      await share(req(`/api/share?kind=${kind}&id=${id}`)), await share(req(`/api/share?url=${page}`)), await oembed(req(`/oembed?url=${page}`)),
      await qr(req(`/qr/${kind}/${id}`), { params }), await art(req(`/share-art/${kind}/${id}/card.jpg`), { params }),
    ]) {
      assert.equal(res.status, 404);
      assert.doesNotMatch(await res.text(), /Unfinished|tomorrow|Hidden|Hush|feedtoken/);
    }
  }
  assert.equal((await share(req(`/api/share?url=${encodeURIComponent(`${SITE}/listen/feedtoken2`)}`))).status, 404);
});

test("titles can't break out of the page", async () => {
  const html = await (await player("show", SHOW)).text();
  assert.ok(!html.includes('Tea </script>') && !html.includes("<b>one</b>"));
  assert.equal((html.match(/<\/script>/g) ?? []).length, 2);
  assert.equal(data(html).show, 'Tea </script> & "Toast"');
});

test("the player's policy lets any site frame it and runs only its own script and style", async () => {
  const res = await player("episode", NEW);
  const html = await res.text();
  const csp = res.headers.get("content-security-policy");
  const sha = (tag) => `'sha256-${createHash("sha256").update(html.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))[1]).digest("base64")}'`;
  assert.ok(csp.includes(`script-src ${sha("script")};`));
  assert.ok(csp.includes(`style-src ${sha("style")};`));
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /frame-ancestors \*$/);
  assert.equal(res.headers.get("set-cookie"), null);
  assert.equal(res.headers.get("x-robots-tag"), "noindex");
  assert.doesNotMatch(html, /googletagmanager|localStorage|sessionStorage|document\.cookie|sentry/i);
});

test("the player's script and the widget are valid JavaScript", async () => {
  const { EMBED_SCRIPT } = await import("../lib/embed-script.ts");
  assert.doesNotThrow(() => new Function(EMBED_SCRIPT));
  const widget = readFileSync("public/widget.js", "utf8");
  assert.doesNotThrow(() => new Function(widget));
  assert.doesNotMatch(widget, /localStorage|document\.cookie|document\.write/);
});

test("the show's maker can switch players off and on; nobody else can", async () => {
  const route = await import("../app/api/shows/[id]/embeds/route.ts");
  const params = { params: Promise.resolve({ id: SHOW }) };
  const put = (body) => route.PUT(new Request(`${SITE}/api/shows/${SHOW}/embeds`, { method: "PUT", body: JSON.stringify(body) }), params);
  caller = null;
  assert.equal((await put({ allowed: false })).status, 401);
  caller = { userId: "somebody-else", role: "member", ownerApproved: false };
  assert.equal((await put({ allowed: false })).status, 404);
  assert.equal((await player("show", SHOW)).status, 200);

  caller = { userId: MAKER, role: "member", ownerApproved: false };
  assert.equal((await put({ allowed: "no" })).status, 400);
  assert.deepEqual(await (await put({ allowed: false })).json(), { allowed: false });
  const off = await player("episode", NEW);
  assert.equal(off.status, 403);
  const words = await off.text();
  assert.match(words, /plays only on NEON/);
  assert.doesNotMatch(words, /feedtoken|<audio/);
  const { GET: oembed } = await import("../app/oembed/route.ts");
  assert.equal((await oembed(req(`/oembed?url=${encodeURIComponent(`${SITE}/shows/${SHOW}`)}`))).status, 404);
  // The link, the preview and the QR code still work.
  const { GET: share } = await import("../app/api/share/route.ts");
  const menu = await (await share(req(`/api/share?kind=show&id=${SHOW}`))).json();
  assert.deepEqual([menu.embed, menu.widget, menu.url], [null, null, `${SITE}/shows/${SHOW}`]);
  assert.deepEqual(await (await put({ allowed: true })).json(), { allowed: true });
  assert.equal((await player("episode", NEW)).status, 200);
});

test("players still work before the database has the new column", async () => {
  const { embedsOff } = await import("../lib/sharing.ts");
  const failing = (message) => async () => { throw new Error(message); };
  assert.equal(await embedsOff(failing("D1_ERROR: no such column: embeds_off"), SHOW), false);
  await assert.rejects(embedsOff(failing("database is locked"), SHOW));
});

test("the share menu has the links, codes and feed for an episode", async () => {
  const { GET } = await import("../app/api/share/route.ts");
  const res = await GET(req(`/api/share?url=${encodeURIComponent(`https://www.needlesslyengineeredonlinenetwork.com/episodes/${NEW}?t=1:23`)}`));
  const menu = await res.json();
  assert.equal(menu.link, `${SITE}/episodes/${NEW}?t=83`);
  assert.equal(menu.native.url, menu.link);
  assert.equal(menu.subscribe.feed_url, `${SITE}/feed/feedtoken1`);
  assert.equal(menu.qr.png, `${SITE}/qr/episode/${NEW}?format=png&t=83`);
  assert.deepEqual(menu.embed.shapes.map((s) => s.id), ["wide", "narrow"]);
  for (const { html } of menu.embed.shapes) {
    assert.ok(html.includes(`src="${SITE}/embed/episode/${NEW}?t=83"`));
    assert.match(html, /title="Newest &lt;b&gt;one&lt;\/b&gt; on NEON"/);
  }
  assert.match(menu.widget.html, new RegExp(`^<script async src="${SITE}/widget\\.js" data-show="${SHOW}" data-position="right" data-size="compact"></script>$`));
  for (const app of menu.apps) assert.ok(/^(https|sms|mailto):/.test(app.href) && !/[<>"\s]/.test(app.href), app.id);
  // A moment past the end is brought back inside the episode.
  assert.equal((await (await GET(req(`/api/share?kind=episode&id=${NEW}&t=99999`))).json()).moment, 599);
});

test("NEON Live has a menu and a player, and says so politely when nothing is on", async () => {
  const { GET: share } = await import("../app/api/share/route.ts");
  const menu = await (await share(req("/api/share?kind=live"))).json();
  assert.equal(menu.url, `${SITE}/live`);
  assert.deepEqual([menu.subscribe, menu.widget], [null, null]);
  const live = await import("../app/embed/live/route.ts");
  const html = await (await live.GET(req("/embed/live"))).text();
  assert.equal(data(html).kind, "live");
  const now = await (await (await import("../app/embed/live/now/route.ts")).GET()).json();
  assert.equal(now.on, false);
});

test("a pasted link becomes a player: oEmbed", async () => {
  const { GET } = await import("../app/oembed/route.ts");
  const ask = async (url, extra = "") => GET(req(`/oembed?url=${encodeURIComponent(url)}${extra}`));
  const answer = await (await ask(`${SITE}/episodes/${NEW}?t=30`, "&maxwidth=500&maxheight=150")).json();
  assert.deepEqual([answer.version, answer.type, answer.width, answer.height], ["1.0", "rich", 500, 150]);
  assert.ok(answer.html.includes(`/embed/episode/${NEW}?t=30`) && answer.html.startsWith("<iframe ") && answer.html.endsWith("</iframe>"));
  assert.equal((await (await ask(`${SITE}/listen/feedtoken1`)).json()).title, 'Tea </script> & "Toast"');
  assert.equal((await (await ask(`${SITE}/live`)).json()).title, "NEON Live");
  for (const url of ["https://evil.example/episodes/" + NEW, `${SITE}/admin`, "javascript:alert(1)", ""]) assert.equal((await ask(url)).status, 404, url);
  assert.equal((await ask(`${SITE}/live`, "&format=xml")).status, 501);
});

test("only a test copy gets links to itself", async () => {
  const { shareOrigin } = await import("../lib/sharing.ts");
  const at = (host) => shareOrigin(new Request("https://x.test/", { headers: { host } }));
  assert.equal(at("neon-pr-1-neon-website.example.workers.dev"), "https://neon-pr-1-neon-website.example.workers.dev");
  assert.equal(at("evil.example"), SITE);
  assert.equal(at("www.needlesslyengineeredonlinenetwork.com"), SITE);
});

test("times are read the ways people write them", async () => {
  const { parseMoment } = await import("../lib/share-links.ts");
  for (const [raw, seconds] of [["83", 83], ["1:23", 83], ["1:02:03", 3723], ["1m23s", 83], ["1h", 3600], ["", 0], [null, 0], ["-5", 0], ["abc", 0], ["1e9", 0]]) {
    assert.equal(parseMoment(raw), seconds, String(raw));
  }
});

test("only the players can be framed by other sites", async () => {
  const { default: config } = await import("../next.config.mjs");
  const entries = await config.headers();
  const framed = entries.find((e) => e.headers.some((h) => h.key === "X-Frame-Options"));
  const guard = new RegExp(`^${framed.source}$`, "i");
  for (const path of ["/", "/login", "/settings", "/embedded", "/embed", "/shows/new", "/api/share", "/x/embed/live"]) assert.ok(guard.test(path), path);
  assert.ok(!guard.test("/embed/live"));
  const src = readFileSync("middleware.ts", "utf8");
  const allowed = new RegExp(src.match(/const PLAYER_PATH = \/(.*)\/;/)[1]);
  for (const path of [`/embed/episode/${NEW}`, `/embed/show/${SHOW}`, "/embed/live", "/embed/live/now"]) assert.ok(allowed.test(path), path);
  for (const path of ["/embed/", "/embed/settings", "/Embed/live", "/embed/episode/../../login", `/embed/episode/${NEW}/x`]) assert.ok(!allowed.test(path), path);
});

test("plays on other sites are counted apart, and audio of a hidden show stops", async () => {
  const { playSource } = await import("../lib/plays.ts");
  assert.equal(playSource({ userAgent: "Mozilla/5.0", tag: "embed" }), "embed");
  assert.equal(playSource({ userAgent: "Googlebot", tag: "embed" }), null);
  assert.match(readFileSync("app/api/episodes/[id]/audio/route.ts", "utf8"), /e\.status = 'published' and s\.is_active and s\.rss_token = \$\{feedToken\}/);
});

test("the QR code matches a known one", async () => {
  const { qrGrid } = await import("../lib/qr.ts");
  const print = (text) => createHash("sha256").update(qrGrid(text).map((r) => r.map(Number).join("")).join("\n")).digest("hex").slice(0, 16);
  // Checked with a phone-style reader (OpenCV) when written, Dec 30 2026.
  assert.equal(print(`${SITE}/live`), "307009e3a82da093");
  assert.equal(print(`${SITE}/episodes/${NEW}?t=83`), "7cbace94f42abc27");
  assert.throws(() => qrGrid("x".repeat(400)), /too long/);
});

test("covers are made small, and one too big to unpack is refused", async () => {
  const { drawSquare, shrinkSquare } = await import("../lib/share-art.ts");
  const { imageInfo } = await import("../lib/cover-upload.ts");
  const small = Buffer.from(await drawSquare(readFileSync("public/dated-covers/5w-usa.jpg"), 480, null));
  assert.deepEqual([imageInfo(small).width, imageInfo(small).height], [480, 480]);
  assert.ok(small.length < 120_000, String(small.length));
  const { encode } = await import("jpeg-js");
  const huge = encode({ width: 3000, height: 3000, data: Buffer.alloc(3000 * 3000 * 4, 200) }, 40).data;
  assert.throws(() => shrinkSquare(huge, 480), /too big/);
  // The resizer is asked first; when it refuses, the picture is made here.
  const refusing = { input: () => { throw new Error("9422"); } };
  assert.ok((await drawSquare(readFileSync("public/dated-covers/5w-usa.jpg"), 100, refusing)).length > 0);
});
