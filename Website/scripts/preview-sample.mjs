// Gives the test copies one real show to look at. Their database is separate
// from the live website's and starts empty, so a player or a clip had nothing
// to play there. This copies two episodes anyone can already hear on NEON
// (their sound, picture and words) into the preview storage, once.
// Run by .github/workflows/preview.yml. It never writes to the live website.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SITE = "https://needlesslyengineeredonlinenetwork.com";
const DATABASE = "neon-preview"; // wrangler.jsonc, "previews"
const BUCKET = "neon-preview-audio";
const SHOW = { id: "2caa1489-b729-49eb-8dfd-5213b204f44f", token: "previewsample00000000000000000001" };
const EPISODES = ["421e22f8-13c8-42b0-a5f4-67c1440538bf", "d8272932-4b20-4889-9ac3-3e191f53b68d"];

const wrangler = (...args) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const text = (value) => `'${String(value ?? "").replaceAll("'", "''")}'`;
// Named as a bot, so a copy is never counted as somebody listening (lib/plays.ts).
const get = async (path) => {
  const res = await fetch(new URL(path, SITE), { headers: { "user-agent": "neon-preview-sample-bot" } });
  if (!res.ok) throw new Error(`${path.split("?")[0]} answered ${res.status}`);
  return res;
};

const there = JSON.parse(wrangler("d1", "execute", DATABASE, "--remote", "--json", "--command", `select count(*) as n from episodes where id in (${EPISODES.map(text).join(",")})`));
if (there[0].results[0].n === EPISODES.length) {
  console.log("The sample show is already there.");
  process.exit(0);
}

const work = mkdtempSync(join(tmpdir(), "sample-"));
const store = (key, bytes, type) => {
  const file = join(work, key.replaceAll("/", "-"));
  writeFileSync(file, bytes);
  wrangler("r2", "object", "put", `${BUCKET}/${key}`, "--file", file, "--content-type", type, "--remote");
};

const sql = [];
let show = null;
for (const id of EPISODES) {
  const menu = await (await get(`/api/share?kind=episode&id=${id}`)).json();
  const page = await (await get(`/embed/episode/${id}`)).text();
  const src = /\/api\/episodes\/[0-9a-f-]+\/audio\?[^"'\\<\s]+/.exec(page.replaceAll("\\u0026", "&").replaceAll("&amp;", "&"))?.[0];
  if (!src) throw new Error(`No sound found for ${menu.title}`);
  const [sound, art, words] = await Promise.all([get(src).then((r) => r.arrayBuffer()), get(`/episode-art/${id}`), get(`/api/episodes/${id}/script?inline=1`).then((r) => r.text())]);
  const [, script, notes] = /^# [^\n]*\n\n([\s\S]*?)(?:\n+---\n\n## Show notes\n\n([\s\S]*?))?\s*$/.exec(words) ?? [];
  if (!script) throw new Error(`No words found for ${menu.title}`);
  const version = id.replaceAll("-", "");
  store(`episodes/${id}`, Buffer.from(sound), "audio/mpeg");
  store(`episode-art/${version}`, Buffer.from(await art.arrayBuffer()), art.headers.get("content-type") ?? "image/png");
  show ??= menu.show.title;
  sql.push(`insert or replace into episodes (id, show_id, title, script, show_notes, audio_url, duration_seconds, byte_size, status, published_at, image_url)
    values (${[id, SHOW.id, menu.title, script, notes, `/api/episodes/${id}/audio`].map(text).join(", ")}, ${Number(menu.seconds) || "null"}, ${sound.byteLength}, 'published', ${text(new Date(Date.now() - sql.length * 86_400_000).toISOString())}, ${text(`/episode-art/${id}?u=${version}`)});`);
  console.log(`Copied ${menu.title}`);
}
sql.unshift(`insert or ignore into shows (id, user_id, title, description, rss_token, genres, is_active)
  select ${[SHOW.id].map(text)}, id, ${text(show)}, 'A sample show, copied from the live website for looking at test copies.', ${text(SHOW.token)}, '["true-crime"]', 1 from users where role = 'member' limit 1;`);
const file = join(work, "sample.sql");
writeFileSync(file, sql.join("\n"));
wrangler("d1", "execute", DATABASE, "--remote", "--yes", "--file", file);
