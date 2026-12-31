// What bots hand in for NEON Live: the format, a person's thumbs, what goes on
// the air, and that a station key and a voice machine's key open different doors.
const { test, mock, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const jar = new Map();
let host = "neon-pr-1.example.dev", owner = null;
mock.module("next/headers", { namedExports: { cookies: async () => ({ get: (k) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: (k, v) => jar.set(k, v) }), headers: async () => new Headers({ host }) } });
mock.module("../lib/token-owner.ts", { namedExports: { ownerId: async () => owner } });
mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: () => {} } });

const { fresh } = require("./helpers/members.cjs");
const { readHandIn, lineFlags } = require("../lib/station-hand-in.ts");
const d = require("../lib/station-desk.ts");
const { slotAt } = require("../lib/station-clock.ts");
const { addMachine, machineFor, listMachines, changeMachine } = require("../lib/machine-jobs.ts");
const { tokenHash } = require("../lib/api-tokens.ts");
const page = require("../app/api/station/route.ts");
const enter = require("../app/api/station/enter/route.ts");
const door = require("../app/api/machine/station/route.ts");

const BREAK = "The drummer has been up since four and it shows. Give him a second and he'll take the stairs three at a time.";
const DJ = { kind: "dj", name: "Mabel Finch", personality: "Quick and warm. Talks like the kettle is on.", music: "Dance-band swing, fast and bright.", hours: ["06:00-09:00"], voice: "american | bright | quick", lines: [BREAK] };
const ORDER = { kind: "order", name: "Friday", play: [{ effect: "dial" }, { talk: "Mabel Finch" }, { song: "milk wagon stomp" }, { show: "Booked and Cooked" }, { song: "Porch Light Reel" }] };
const j = JSON.stringify;
let sql;
beforeEach(async () => { sql = await fresh(); process.env.STATION_TEST = "1"; jar.clear(); host = "neon-pr-1.example.dev"; owner = null; });
afterEach(() => { delete process.env.STATION_TEST; });
const items = async () => (await d.readDesk(sql)).items;

test("the format: every example in it is read, also with a bot's chatter around it", () => {
  for (const one of [DJ, ORDER, { kind: "lines", dj: "Mabel Finch", lines: [BREAK, { text: BREAK, song: "X", effect: "rain" }] }, { kind: "words", words: [{ word: "Stiff", means: "read, not said" }] }]) assert.equal(readHandIn(j(one)).ok, true, one.kind);
  assert.equal(readHandIn(`Here you go! ${j(DJ)} Hope it helps.`).ok, true, "chatter with no code box");
  const chatty = readHandIn(`Here you go!\n\`\`\`json\n${j(DJ)}\n\`\`\`\nAnd the order:\n\`\`\`json\n${j(ORDER)}\n\`\`\``);
  assert.deepEqual(chatty.handIn.items.map((i) => i.kind), ["dj", "line", "order"]);
});

test("what's wrong is said in words a bot can fix", () => {
  const wrong = (one) => readHandIn(typeof one === "string" ? one : j(one)).problems.join(" ");
  assert.match(wrong("{ nope"), /can't be read/);
  assert.match(wrong({ kind: "song" }), /"dj", "lines", "order" or "words"/);
  assert.match(wrong({ ...DJ, hours: ["mornings"] }), /06:00-09:00/);
  assert.match(wrong({ ...ORDER, play: [{ song: "Nope" }] }), /no song called "Nope".*Milk Wagon Stomp/);
  for (const show of ["Diamond Hands", "5:01 Diamond Hands", "Beating the S&P"]) assert.match(wrong({ ...ORDER, play: [{ show }] }), /can't play here/);
  assert.match(wrong({ ...DJ, name: "Sterling" }), /taken/);
  assert.match(wrong({ ...DJ, lines: ["Ask Sterling. He knows."] }), /Leave it out/);
  assert.deepEqual(lineFlags(BREAK), []);
  assert.match(lineFlags("Too short.").join(" "), /Short.*One sentence/);
});

test("everything waits for a person, and only a thumbs up counts", async () => {
  assert.equal((await d.handIn(sql, j([DJ, ORDER]), null)).added, 3);
  assert.ok((await items()).every((i) => i.state === "waiting"));
  assert.deepEqual([await d.approvedDjs(sql), await d.approvedOrder(sql)], [[], null]);
  // The same break again isn't judged twice.
  const again = await d.handIn(sql, j({ kind: "lines", dj: "mabel finch", lines: [BREAK] }), null);
  assert.deepEqual([again.added, again.same], [0, 1]);
  const [dj, line] = ["dj", "line"];
  const find = async (kind) => (await items()).find((i) => i.kind === kind);
  await d.judge(sql, (await find(dj)).id, true, "", "");
  await d.judge(sql, (await find(line)).id, false, " Stiff ", "Say it, don't read it.");
  assert.equal((await d.approvedDjs(sql))[0].name, "Mabel Finch");
  const seen = await d.forBots(sql);
  assert.deepEqual(seen.words.map((w) => w.word), ["stiff"], "a new word joins the list");
  const note = seen.notes.find((n) => n.about === BREAK);
  assert.deepEqual([note.dj, note.thumb, note.word, note.reason], ["Mabel Finch", "down", "stiff", "Say it, don't read it."]);
});

test("a DJ has one approved version, and a new draft doesn't touch it", async () => {
  await d.handIn(sql, j(DJ), null);
  const first = (await items()).find((i) => i.kind === "dj");
  await d.judge(sql, first.id, true, "", "");
  await d.handIn(sql, j({ ...DJ, music: "Slower." }), null);
  await d.handIn(sql, j({ ...DJ, music: "Slower still." }), null);
  assert.equal((await d.approvedDjs(sql))[0].body.music, DJ.music);
  const drafts = (await items()).filter((i) => i.kind === "dj" && i.state === "waiting");
  assert.deepEqual(drafts.map((i) => i.body.music), ["Slower still."]);
  await d.judge(sql, drafts[0].id, true, "", "");
  assert.deepEqual((await d.approvedDjs(sql)).map((x) => x.body.music), ["Slower still."]);
});

test("breaks need a DJ, and a runaway bot is stopped", async () => {
  assert.match((await d.handIn(sql, j({ kind: "lines", dj: "Nobody", lines: [BREAK] }), null)).problems[0], /Hand in the DJ first/);
  await d.handIn(sql, j(DJ), null);
  const many = (n) => j({ kind: "lines", dj: "Mabel Finch", lines: Array.from({ length: 50 }, (_, i) => `${BREAK} Take ${n} ${i}.`) });
  let last;
  for (let n = 0; n < 9; n++) last = await d.handIn(sql, many(n), null);
  assert.equal(last.status, 429);
});

test("an approved order plays from its start, goes round, and passes over what has no sound", async () => {
  await d.handIn(sql, j([DJ, ORDER]), null);
  const order = (await items()).find((i) => i.kind === "order");
  await d.judge(sql, order.id, true, "", "");
  const list = await d.approvedOrder(sql);
  assert.equal(list.reels.length, 3, "dial and two songs");
  assert.match(slotAt(list, list.from).src, /effect-dial/);
  const round = list.reels.reduce((n, r) => n + r.seconds, 0) * 1000;
  assert.match(slotAt(list, list.from + round * 5 + 5000).src, /milk-wagon/);
  assert.deepEqual(d.orderList(ORDER, 0).skipped.length, 2);
  assert.match((await items()).find((i) => i.kind === "order").flags.join(" "), /Passed over for now: Mabel Finch \(no voice recorded yet\), Booked and Cooked/);
  // Too little to be a station: what was on stays on.
  assert.equal(d.orderList({ play: [{ effect: "dial" }] }, 0).list, null);
  await d.judge(sql, order.id, false, "", "");
  assert.equal(await d.approvedOrder(sql), null);
});

test("a station key opens the station's door only, and can't approve", async () => {
  const bot = await addMachine(sql, "Hermes", 0, "station");
  const bat = await addMachine(sql, "The bat", 0);
  const as = (key) => `Bearer ${key}`;
  assert.equal(await machineFor(sql, as(bot.key)), null, "never given a member's words");
  assert.equal(await machineFor(sql, as(bat.key), "station"), null);
  assert.deepEqual((await listMachines(sql)).map((m) => m.name), ["The bat"]);
  const ask = (key, body) => new Request("https://x/api/machine/station", { method: body ? "POST" : "GET", body, headers: { authorization: as(key) } });
  assert.equal((await door.POST(ask(bat.key, j(DJ)))).status, 401);
  const sent = await door.POST(ask(bot.key, j(DJ)));
  assert.equal(sent.status, 201);
  assert.ok((await items()).every((i) => i.state === "waiting"));
  assert.equal((await door.POST(ask(bot.key, "nope"))).status, 422);
  assert.equal((await (await door.GET(ask(bot.key))).json()).waiting, 2);
  assert.equal((await page.GET()).status, 404, "the key isn't a way to the desk");
  await changeMachine(sql, bot.id, { enabled: false });
  assert.equal((await door.GET(ask(bot.key))).status, 401);
});

test("the desk: a test link or an owner, and never on the live website", async () => {
  const key = "ab".repeat(24);
  await sql`insert into app_settings (key, value) values ('station_test_key', ${await tokenHash(key)})`;
  const go = (k) => enter.GET(new Request(`https://x/api/station/enter?key=${k}`));
  const post = (body, type = "application/json") => page.POST(new Request("https://x/api/station", { method: "POST", body: j(body), headers: { "content-type": type } }));
  assert.equal((await go("00".repeat(24))).status, 404);
  assert.equal((await post({ do: "word", word: "x" })).status, 404);
  assert.equal((await go(key)).status, 303);
  assert.equal((await post({ do: "word", word: "x" }, "text/plain")).status, 415);
  const { done, desk } = await (await post({ do: "hand-in", text: j(DJ) })).json();
  assert.deepEqual([done.added, desk.items.length], [2, 2]);
  assert.match((await (await post({ do: "bot-key" })).json()).key, /^neonm_/);
  host = "www.needlesslyengineeredonlinenetwork.com";
  assert.equal((await page.GET()).status, 404);
  assert.equal((await door.GET(new Request("https://x/"))).status, 404);
  host = "x.dev"; delete process.env.STATION_TEST; owner = "boss";
  assert.equal((await page.GET()).status, 404);
});
