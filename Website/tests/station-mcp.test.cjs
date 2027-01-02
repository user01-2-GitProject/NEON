// Hermes's way in: the station as tools, and the voice an approved break gets.
const { test, mock, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

let host = "neon-pr-1.example.dev";
mock.module("next/headers", { namedExports: { cookies: async () => ({ get: () => undefined, set: () => {} }), headers: async () => new Headers({ host }) } });
mock.module("../lib/token-owner.ts", { namedExports: { ownerId: async () => null } });
mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: () => {} } });
const shelf = new Map();
mock.module("../lib/storage.ts", { namedExports: { getStorage: () => ({ putLiveTurn: async (k, bytes, contentType) => void shelf.set(k, { bytes, contentType }), getLiveTurn: async (k) => shelf.get(k) ?? null }) } });

const { fresh } = require("./helpers/members.cjs");
const d = require("../lib/station-desk.ts");
const { voiceBreak, voiceFor } = require("../lib/station-voice.ts");
const { stationAhead } = require("../lib/station.ts");
const { addMachine, changeMachine } = require("../lib/machine-jobs.ts");
const mcp = require("../app/api/machine/station/mcp/route.ts");
const sound = require("../app/embed/live/audio/[file]/route.ts");

const BREAK = "The drummer has been up since four and it shows. Give him a second and he'll take the stairs three at a time.";
const SPEECH = readFileSync("public/embed-files/station-test/talk-2.mp3");
let sql, bot;
beforeEach(async () => { sql = await fresh(); process.env.STATION_TEST = "1"; host = "neon-pr-1.example.dev"; shelf.clear(); bot = await addMachine(sql, "Hermes", 0, "station"); });
afterEach(() => { delete process.env.STATION_TEST; });

const post = (body, key = bot.key) => mcp.POST(new Request("https://x/api/machine/station/mcp", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { authorization: `Bearer ${key}` } }));
const rpc = async (method, params) => (await post({ jsonrpc: "2.0", id: 7, method, params })).json();
const use = async (name, args) => { const { result } = await rpc("tools/call", { name, arguments: args }); return { failed: result.isError, ...JSON.parse(result.content[0].text) }; };
const items = async (kind) => (await d.readDesk(sql)).items.filter((i) => i.kind === kind);
const mabel = (over) => use("hand_in_dj", { name: "Mabel Finch", personality: "Quick and warm.", music: "Fast swing.", voice: "luna", ...over });
/** A voice that always says the same thing, and remembers what it was asked. */
const voice = () => { const asked = []; return { asked, run: async (_m, input) => { asked.push(input); return new Response(SPEECH); } }; };

test("the handshake, and what isn't a request", async () => {
  const hello = await rpc("initialize", { protocolVersion: "2025-06-18" });
  assert.deepEqual([hello.id, hello.result.protocolVersion], [7, "2025-06-18"]);
  assert.equal((await rpc("initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion, "2025-11-25");
  assert.equal((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  assert.equal((await mcp.GET()).status, 405);
  assert.equal((await rpc("resources/list")).error.code, -32601);
  assert.equal((await (await post("{ nope")).json()).error.code, -32700);
  assert.equal((await (await post([])).json()).error.code, -32600);
  assert.equal((await rpc("tools/call", { name: "approve" })).error.code, -32602);
});

test("only a station key that is on, and never the live website", async () => {
  const bat = await addMachine(sql, "The bat", 0);
  const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
  assert.equal((await post(ping)).status, 200);
  assert.equal((await post(ping, bat.key)).status, 401);
  assert.equal((await post(ping, "")).status, 401);
  host = "needlesslyengineeredonlinenetwork.com";
  assert.equal((await post(ping)).status, 404);
  host = "x.dev";
  await changeMachine(sql, bot.id, { enabled: false });
  assert.equal((await post(ping)).status, 401);
});

test("a DJ hands things in through the tools, it all waits, and no tool approves", async () => {
  const { result } = await rpc("tools/list");
  assert.deepEqual(result.tools.map((t) => t.name), ["whats_on", "station_notes", "hand_in_breaks", "hand_in_play_order", "hand_in_dj"]);
  const early = await use("hand_in_breaks", { dj: "Mabel Finch", lines: [{ text: BREAK }] });
  assert.deepEqual([early.failed, /Hand in the DJ first/.test(early.problems[0])], [true, true]);
  assert.equal((await mabel()).added, 1);
  assert.equal((await use("hand_in_breaks", { dj: "Mabel Finch", lines: [{ text: BREAK }] })).added, 1);
  // What a tool isn't meant to take is not passed on.
  await use("hand_in_play_order", { name: "Friday", state: "approved", kind: "words", play: [{ song: "Porch Light Reel" }] });
  const { items: all } = await d.readDesk(sql);
  assert.deepEqual([all.length, all.every((i) => i.state === "waiting")], [3, true]);
  assert.equal((await use("whats_on")).on, true);
  const { songs } = await use("station_notes");
  for (const genre of ["EDM", "trap", "jazz"]) assert.ok(songs.some((s) => s.genre === genre), genre);
});

test("a DJ can ask for only its own notes", async () => {
  await mabel();
  await mabel({ name: "Ray" });
  for (const i of await items("dj")) await d.judge(sql, i.id, true, "", `For ${i.name}`);
  assert.equal((await use("station_notes")).notes.length, 2);
  assert.deepEqual((await use("station_notes", { dj: "mabel finch" })).notes.map((n) => n.reason), ["For Mabel Finch"]);
});

test("what's on, and what comes next, in order", async () => {
  for (let m = 0; m < 12; m++) {
    const at = Date.parse("2027-01-05T12:00:00Z") + m * 31_000;
    const { now, next } = await stationAhead(new Date(at));
    assert.ok(Date.parse(now.at) <= at && now.seconds_left >= 0);
    assert.equal(next.length, 12);
    for (let i = 0; i < next.length; i++) assert.ok(Date.parse(next[i].at) >= (i ? Date.parse(next[i - 1].at) : at));
  }
});

test("a break is read aloud only after a thumbs up, once, in the DJ's own voice", async () => {
  await mabel();
  await use("hand_in_breaks", { dj: "Mabel Finch", lines: [{ text: BREAK }] });
  const [line] = await items("line");
  const ai = voice();
  assert.equal(await voiceBreak(sql, line.id, ai), false);
  assert.equal(ai.asked.length, 0, "waiting");
  const hear = () => sound.GET(new Request("https://x/"), { params: Promise.resolve({ file: `break-${line.id}.mp3` }) });
  await d.judge(sql, line.id, true, "", "");
  assert.match((await items("line"))[0].flags.join(" "), /no recording yet/);
  assert.equal((await hear()).status, 404);
  assert.equal(await voiceBreak(sql, line.id, ai), true);
  assert.equal(await voiceBreak(sql, line.id, ai), true);
  assert.deepEqual(ai.asked, [{ text: BREAK, speaker: "luna", encoding: "mp3" }]);
  assert.deepEqual([(await hear()).status, (await items("line"))[0].flags], [200, []]);
  await d.judge(sql, line.id, false, "", "");
  assert.equal((await hear()).status, 404, "taken off, so nobody can hear it");
});

test("a voice that fails, or a used up day, leaves the break silent", async () => {
  await mabel();
  const many = Array.from({ length: 30 }, (_, i) => ({ text: `${BREAK} Take ${i}.` }));
  await use("hand_in_breaks", { dj: "Mabel Finch", lines: many });
  const lines = await items("line");
  for (const l of lines) await d.judge(sql, l.id, true, "", "");
  assert.equal(await voiceBreak(sql, lines[0].id, null), false);
  assert.equal(await voiceBreak(sql, lines[0].id, { run: async () => new Response("no", { status: 429 }) }), false);
  assert.equal(await voiceBreak(sql, lines[0].id, { run: async () => new Response("not sound") }), false);
  assert.equal(shelf.size, 0);
  const ai = voice();
  let read = 0;
  for (const l of lines) read += Number(await voiceBreak(sql, l.id, ai));
  assert.ok(read > 10 && read < lines.length, `${read} read`);
  assert.ok(ai.asked.reduce((n, a) => n + a.text.length, 0) <= 3000);
});

test("approved breaks take turns in the order, and one about a song comes right before it", async () => {
  await mabel();
  await use("hand_in_breaks", { dj: "Mabel Finch", lines: [{ text: `One. ${BREAK}` }, { text: `Two. ${BREAK}` }, { text: `Reel. ${BREAK}`, song: "Porch Light Reel" }] });
  const talk = { talk: "mabel finch" };
  await use("hand_in_play_order", { name: "Friday", play: [talk, { song: "Milk Wagon Stomp" }, talk, { song: "Porch Light Reel" }, talk, { song: "Milk Wagon Stomp" }] });
  const byText = {};
  for (const l of (await items("line")).reverse()) { await d.judge(sql, l.id, true, "", ""); await voiceBreak(sql, l.id, voice()); byText[l.body.text.split(".")[0]] = d.breakSrc(l.id); }
  const [order] = await items("order");
  assert.deepEqual(order.flags, [], "nothing passed over");
  await d.judge(sql, order.id, true, "", "");
  const srcs = (await d.approvedOrder(sql)).reels.map((r) => r.src);
  assert.equal(srcs.length, 6);
  assert.equal(srcs[2], byText.Reel);
  assert.deepEqual(new Set([srcs[0], srcs[4]]), new Set([byText.One, byText.Two]));
});

test("a DJ's voice is the one named, or always the same one", () => {
  assert.equal(voiceFor("Ray", "Irish, like Angus"), "angus");
  assert.equal(voiceFor("Ray", "american | quick"), voiceFor("ray", ""));
});
