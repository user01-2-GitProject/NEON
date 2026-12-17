// Tiny HTTP wrapper around ffmpeg/ffprobe, called only by the NEON Worker.
//   POST /probe   body: mp3 bytes                    -> {"seconds": number|null}
//   POST /edge-tts body: {"text","voice"} (text already XML-escaped) -> mp3 bytes
//   POST /splice  multipart: original, replacement, boundary, fade -> mp3 bytes
//   POST /join    multipart: part0, part1, ... (any audio type)   -> one mp3
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as join_ } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function body(req) {
  const parts = [];
  for await (const c of req) parts.push(c);
  return Buffer.concat(parts);
}

async function withDir(fn) {
  const dir = await mkdtemp(join_(tmpdir(), "neon-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function probe(audio) {
  return withDir(async (dir) => {
    const file = join_(dir, "a.mp3");
    await writeFile(file, audio);
    try {
      const { stdout } = await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file], { timeout: 30_000 });
      const s = Number.parseFloat(stdout.trim());
      return Number.isFinite(s) && s > 0 ? s : null;
    } catch {
      return null;
    }
  });
}

async function splice(form) {
  const original = Buffer.from(await form.get("original").arrayBuffer());
  const replacement = Buffer.from(await form.get("replacement").arrayBuffer());
  const boundary = Number(form.get("boundary"));
  const fade = Number(form.get("fade"));
  return withDir(async (dir) => {
    const head = join_(dir, "original.mp3"), tail = join_(dir, "replacement.mp3"), out = join_(dir, "spliced.mp3");
    await writeFile(head, original);
    await writeFile(tail, replacement);
    const headEnd = (boundary + fade / 2).toFixed(3);
    const filter = [
      `[0:a]aresample=44100,aformat=channel_layouts=mono,atrim=0:${headEnd},asetpts=PTS-STARTPTS[head]`,
      "[1:a]aresample=44100,aformat=channel_layouts=mono,asetpts=PTS-STARTPTS[tail]",
      `[head][tail]acrossfade=d=${fade.toFixed(3)}:c1=tri:c2=tri[out]`,
    ].join(";");
    await exec("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", head, "-i", tail, "-filter_complex", filter, "-map", "[out]", "-vn", "-c:a", "libmp3lame", "-b:a", "128k", "-f", "mp3", out], { timeout: 300_000, maxBuffer: 4 * 1024 * 1024 });
    return readFile(out);
  });
}

// Plays the parts one after another (any format ffmpeg reads: mp3, wav, m4a,
// ogg, flac...) and writes one mp3. Used for the NEON plug: plug-1 + episode
// + plug-2. Every part is brought to the same rate and channels first.
async function join(form) {
  const parts = [];
  for (let i = 0; form.get(`part${i}`); i++) parts.push(Buffer.from(await form.get(`part${i}`).arrayBuffer()));
  if (!parts.length) throw new Error("nothing to join");
  return withDir(async (dir) => {
    const inputs = [];
    for (let i = 0; i < parts.length; i++) {
      const file = join_(dir, `part${i}`);
      await writeFile(file, parts[i]);
      inputs.push("-i", file);
    }
    const out = join_(dir, "joined.mp3");
    const norm = parts.map((_, i) => `[${i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono,asetpts=PTS-STARTPTS[a${i}]`);
    const filter = [...norm, `${parts.map((_, i) => `[a${i}]`).join("")}concat=n=${parts.length}:v=0:a=1[out]`].join(";");
    await exec("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", filter, "-map", "[out]", "-vn", "-c:a", "libmp3lame", "-b:a", "128k", "-f", "mp3", out], { timeout: 600_000, maxBuffer: 4 * 1024 * 1024 });
    return readFile(out);
  });
}

async function edgeTts({ text, voice }) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text);
    const parts = [];
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out after 90 seconds")), 90_000);
      audioStream.on("data", (c) => parts.push(Buffer.from(c)));
      audioStream.on("end", () => { clearTimeout(timer); resolve(); });
      audioStream.on("close", () => { clearTimeout(timer); resolve(); });
      audioStream.on("error", (e) => { clearTimeout(timer); reject(e); });
    });
    const audio = Buffer.concat(parts);
    if (!audio.length) throw new Error("no audio came back");
    return audio;
  } finally {
    try { tts.close(); } catch {}
  }
}

createServer(async (req, res) => {
  try {
    const raw = await body(req);
    if (req.method === "POST" && req.url === "/probe") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ seconds: await probe(raw) }));
    }
    if (req.method === "POST" && req.url === "/edge-tts") {
      const out = await edgeTts(JSON.parse(raw.toString("utf8")));
      res.writeHead(200, { "content-type": "audio/mpeg" });
      return res.end(out);
    }
    if (req.method === "POST" && req.url === "/splice") {
      const form = await new Response(raw, { headers: { "content-type": req.headers["content-type"] } }).formData();
      const out = await splice(form);
      res.writeHead(200, { "content-type": "audio/mpeg" });
      return res.end(out);
    }
    if (req.method === "POST" && req.url === "/join") {
      const form = await new Response(raw, { headers: { "content-type": req.headers["content-type"] } }).formData();
      const out = await join(form);
      res.writeHead(200, { "content-type": "audio/mpeg" });
      return res.end(out);
    }
    res.writeHead(404).end();
  } catch (err) {
    res.writeHead(500, { "content-type": "text/plain" }).end(String(err?.message || err).slice(0, 300));
  }
}).listen(8080);
