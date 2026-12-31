// Gives the test copies one real show to look at. Their database is separate
// from the live website's and starts empty, so a player or a clip had nothing
// to play there. This copies two published episodes (sound, picture and words)
// into the preview storage, once. From the live website it only ever reads, and
// only those two, and only while they are public.
// Run by .github/workflows/preview.yml.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LIVE = { database: "neon", bucket: "neon-audio" };
const PREVIEW = { database: "neon-preview", bucket: "neon-preview-audio" }; // wrangler.jsonc, "previews"
const SHOW = { id: "2caa1489-b729-49eb-8dfd-5213b204f44f", token: "previewsample00000000000000000001" };
const EPISODES = ["421e22f8-13c8-42b0-a5f4-67c1440538bf", "d8272932-4b20-4889-9ac3-3e191f53b68d"];

const wrangler = (...args) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64_000_000 });
const read = (database, query) => JSON.parse(wrangler("d1", "execute", database, "--remote", "--json", "--command", query))[0].results;
const value = (v) => (v === null || v === undefined ? "null" : typeof v === "number" ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
const ids = EPISODES.map(value).join(", ");

if (read(PREVIEW.database, `select id from episodes where id in (${ids})`).length === EPISODES.length) {
  console.log("The sample show is already there.");
  process.exit(0);
}

const COLUMNS = ["id", "show_id", "title", "script", "show_notes", "audio_url", "duration_seconds", "byte_size", "audio_content_type", "status", "published_at", "image_url", "voices"];
const episodes = read(LIVE.database, `
  select ${COLUMNS.map((c) => `e.${c}`).join(", ")}, s.title as show_title, s.description as show_description, s.genres as show_genres
  from episodes e join shows s on s.id = e.show_id
  where e.id in (${ids}) and e.show_id = ${value(SHOW.id)} and e.status = 'published' and s.is_active`);
if (!episodes.length) throw new Error("The sample episodes aren't public any more. Pick others.");

const work = mkdtempSync(join(tmpdir(), "sample-"));
function copy(key, type) {
  const file = join(work, key.replaceAll("/", "-"));
  wrangler("r2", "object", "get", `${LIVE.bucket}/${key}`, "--file", file, "--remote");
  wrangler("r2", "object", "put", `${PREVIEW.bucket}/${key}`, "--file", file, "--content-type", type, "--remote");
}

const [{ show_title, show_description, show_genres }] = episodes;
const sql = [`insert or ignore into shows (id, user_id, title, description, genres, rss_token, is_active)
  select ${[SHOW.id].map(value)}, id, ${[show_title, show_description, show_genres, SHOW.token].map(value).join(", ")}, 1 from users where role = 'member' limit 1;`];
for (const episode of episodes) {
  copy(`episodes/${episode.id}`, episode.audio_content_type);
  const picture = /\?u=([0-9a-f]{32})$/.exec(episode.image_url ?? "")?.[1];
  if (picture) copy(`episode-art/${picture}`, "image/png");
  sql.push(`insert or replace into episodes (${COLUMNS.join(", ")}) values (${COLUMNS.map((c) => value(episode[c])).join(", ")});`);
  console.log(`Copied ${episode.title}`);
}
const file = join(work, "sample.sql");
writeFileSync(file, sql.join("\n"));
wrangler("d1", "execute", PREVIEW.database, "--remote", "--yes", "--file", file);
