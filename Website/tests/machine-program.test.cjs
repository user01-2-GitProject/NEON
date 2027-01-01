// The program that runs on NEON's own machines (Tools/voice-machine), against
// the website's real routes: it asks, hums, and hands in what the website keeps.
const { test, mock } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { createServer } = require("node:http");
const { readFileSync, existsSync, mkdtempSync, writeFileSync, chmodSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const saved = [];
const clips = new Map();
mock.module("@opennextjs/cloudflare", { namedExports: { getCloudflareContext: async () => ({ env: { JOBS: { send: async () => {} } } }) } });
mock.module("../lib/storage.ts", { namedExports: { getStorage: () => ({ putPiece: async (job, name, bytes) => void saved.push({ job, name, bytes }), getPiece: async (job, name) => (name === "clip.wav" ? clips.get(job) ?? null : null) }) } });
mock.module("../sentry.server.config.ts", { namedExports: { captureServerException: () => {} } });

const { fresh, addShow } = require("./helpers/members.cjs");
const m = require("../lib/machine-jobs.ts");
const { mp3Seconds } = require("../lib/mp3.ts");
const program = join(__dirname, "../../Tools/voice-machine/neon_machine.py");
const has = (cmd, flag) => spawnSync(cmd, [flag]).status === 0;
const skip = has("python3", "--version") && has("ffmpeg", "-version") ? false : "needs python3 and ffmpeg";

/** The website's own routes on this computer, and what was asked of them. */
async function website() {
  const next = require("../app/api/machine/next/route.ts");
  const handIn = require("../app/api/machine/pieces/[id]/route.ts");
  const clip = require("../app/api/machine/clips/[id]/route.ts");
  const seen = [];
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const p of req) parts.push(p);
    const request = new Request(`http://localhost${req.url}`, { method: req.method, headers: req.headers, body: Buffer.concat(parts) });
    const [, kind, id] = /^\/api\/machine\/(pieces|clips)\/(\w+)$/.exec(req.url) ?? [];
    const answer = id ? await (kind === "clips" ? clip : handIn).POST(request, { params: Promise.resolve({ id }) }) : await next.POST(request);
    seen.push(`${{ pieces: "piece", clips: "clip" }[kind] ?? "next"} ${answer.status}`);
    res.writeHead(answer.status, Object.fromEntries(answer.headers)).end(Buffer.from(await answer.arrayBuffer()));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, seen, url: `http://127.0.0.1:${server.address().port}` };
}

/** Runs the program until `done` or 20 seconds. */
async function run(args, done) {
  let out = "";
  const child = spawn("python3", ["-I", program, ...args]);
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  const ended = new Promise((resolve) => child.on("close", resolve));
  const until = Date.now() + 20_000;
  while (child.exitCode === null && Date.now() < until && !(await done(out))) await new Promise((r) => setTimeout(r, 50));
  child.kill();
  await ended;
  return out;
}

test("it reads what is in line, and what it sends is kept", { skip }, async () => {
  const sql = await fresh({ live: false, machineShows: ["all"] });
  const { server, seen, url } = await website();
  const dir = mkdtempSync(join(tmpdir(), "machine-"));
  try {
    const show = await addShow("ann");
    await sql`insert into episodes (id, show_id, title, script, status) values ('e1', ${show}, 'One', 'x', 'draft')`;
    await sql`insert into runs (id, show_id, episode_id, status) values ('r1', ${show}, 'e1', 'running')`;
    // Words that would leave a file behind if a shell ever saw them.
    const mark = join(dir, "a-shell-ran");
    const texts = [`$(touch ${mark}) \`touch ${mark}\` ; touch ${mark} | 'quotes" --help %s {rate}`, "Second. ".repeat(20)];
    await m.lineUp(sql, "r1", "e1", { kind: "audio", runId: "r1", episodeId: "e1" }, texts.map((text, i) => ({ id: `${i}-abc`, position: i, line: { text, voice: "pocket:bookworm" } })));
    await sql`insert into app_settings (key, value) values ('voice_sample:bookworm', 'x')`;
    const { key } = await m.addMachine(sql, "The bat", 0);
    const file = join(dir, "key");
    writeFileSync(file, key + "\n", { mode: 0o600 });
    const args = ["--website", url, "--key-file", file, "--test-tone", "bookworm"];

    const out = await run(args, async () => seen.includes("next 204"));
    assert.deepEqual(seen, ["next 200", "piece 204", "next 200", "piece 204", "next 204"], out);
    assert.deepEqual(saved.map((s) => s.name.replace(/_\d+_/, "_").replace(/_[0-9a-f]{32}$/, "")), ["0-abc_pocket", "1-abc_pocket"]);
    saved.forEach((s, i) => assert.ok(Math.abs(mp3Seconds(s.bytes) - texts[i].length / 15) < 0.3));
    assert.equal(existsSync(mark), false);
    assert.ok(!out.includes("Second") && !out.includes("touch") && !out.includes(key), "no words and no key in the log");

    chmodSync(file, 0o644);
    assert.match(await run(args, async () => false), /chmod 600/);
    chmodSync(file, 0o600);
    assert.match(await run(["--website", "http://example.com", "--key-file", file, "--test-tone", "x"], async () => false), /https/);
  } finally {
    server.close();
  }
});

test("a donated voice comes with its piece, and not after it was taken back", { skip }, async () => {
  process.env.VOICE_DONATIONS = "on";
  const sql = await fresh({ live: false, machineShows: ["all"] });
  const { toWav } = require("../lib/voice-donation-wav.ts");
  const { server, seen, url } = await website();
  saved.length = 0;
  const file = join(mkdtempSync(join(tmpdir(), "machine-")), "key");
  try {
    const [id, gone] = ["a".repeat(32), "b".repeat(32)];
    await sql`insert into voice_donations (id, user_id, status) values (${id}, 'ann', 'recording'), (${gone}, 'bo', 'recording')`;
    for (const d of [id, gone]) await m.lineUp(sql, `donation-${d}`, d, {}, [{ id: "copy-1", position: 0, line: { text: "Hello from NEON.", voice: `pocket:donated-${d}` } }]);
    // The second one's sound is already deleted when a machine asks for it.
    clips.set(`donation-${id}`, toWav(new Int16Array(24000)));
    writeFileSync(file, (await m.addMachine(sql, "The bat", 0)).key, { mode: 0o600 });
    const out = await run(["--website", url, "--key-file", file, "--test-tone", "x"], async () => seen.filter((s) => s.startsWith("clip")).length === 2);
    assert.deepEqual(seen, ["next 200", "clip 200", "piece 204", "next 200", "clip 409"], out);
    assert.deepEqual(saved.map((s) => s.job), [`donation-${id}`]);
    assert.match(out, /a donated voice/);
    assert.ok(!out.includes(id), "no donor's number in the log");
  } finally {
    delete process.env.VOICE_DONATIONS;
    server.close();
  }
});

test("the machine opens nothing but the website's own kind of clip", { skip }, () => {
  const { toWav } = require("../lib/voice-donation-wav.ts");
  const dir = mkdtempSync(join(tmpdir(), "machine-"));
  const ok = (bytes) => {
    writeFileSync(join(dir, "clip"), bytes);
    return spawnSync("python3", ["-c", "import sys; sys.path.insert(0, sys.argv[1]); from neon_machine import right_clip; print(right_clip(open(sys.argv[2], 'rb').read()))", join(program, ".."), join(dir, "clip")]).stdout.toString().trim();
  };
  assert.equal(ok(toWav(new Int16Array(24000 * 30))), "True");
  assert.equal(ok(toWav(new Int16Array(24000 * 30 + 1))), "False");
  assert.equal(ok(toWav(new Int16Array(0))), "False");
  assert.equal(ok(Buffer.from("RIFF".padEnd(100, "x"))), "False");
});

test("the installer wants an ffmpeg the reader can use, not one in someone's home", () => {
  const install = readFileSync(join(program, "..", "install.sh"), "utf8");
  assert.match(install, /PATH=\/usr\/local\/bin:\/usr\/bin:\/bin command -v ffmpeg/);
  assert.match(readFileSync(join(program, "..", "neon-voice.service"), "utf8"), /ProtectHome=yes/);
});
