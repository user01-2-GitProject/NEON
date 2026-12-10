#!/usr/bin/env node
// Publish one episode straight into NEON's own storage (R2 bucket neon-audio,
// under feeds/<show>/...). Replaces the old deploy_pages.py step that pushed to
// the retired "neon-feeds" Pages site. The site serves these at
// https://www.needlesslyengineeredonlinenetwork.com/<show>/...
//
//   node scripts/publish-episode.mjs --show 501-diamond-hands \
//     --mp3 ./ep.mp3 --art ./cover.jpg --title "The Show-Me Session" \
//     --description "Episode 9. ..." [--slug 2026-10-30-the-show-me-session] \
//     [--guid ep-...] [--episode 9] [--duration 1130] [--pubdate ISO] [--dry-run]
//
// Needs wrangler signed in to the NEON Cloudflare account (CLOUDFLARE_API_TOKEN).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { randomUUID } from "node:crypto";

export const SITE = "https://www.needlesslyengineeredonlinenetwork.com";
export const BUCKET = "neon-audio";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function slugify(title, date) {
  const d = date.toISOString().slice(0, 10);
  const t = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${d}-${t}`;
}

export function nextEpisodeNumber(feedXml) {
  const nums = [...feedXml.matchAll(/<itunes:episode>(\d+)<\/itunes:episode>/g)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) + 1 : 1;
}

export function buildItem(o) {
  return [
    "    <item>",
    `      <title>${esc(o.title)}</title>`,
    `      <description>${esc(o.description)}</description>`,
    `      <pubDate>${o.pubDate.toUTCString().replace("GMT", "+0000")}</pubDate>`,
    `      <enclosure url="${SITE}/${o.show}/episodes/${o.slug}.mp3" length="${o.length}" type="audio/mpeg"/>`,
    `      <guid isPermaLink="false">${esc(o.guid)}</guid>`,
    o.duration ? `      <itunes:duration>${o.duration}</itunes:duration>` : null,
    `      <itunes:episode>${o.episode}</itunes:episode>`,
    "      <itunes:episodeType>full</itunes:episodeType>",
    o.artExt ? `      <itunes:image href="${SITE}/${o.show}/art/${o.slug}${o.artExt}"/>` : null,
    "    </item>",
  ].filter(Boolean).join("\n");
}

/** Put the new item first (newest on top). Refuses a duplicate guid. */
export function insertItem(feedXml, itemXml, guid) {
  if (feedXml.includes(`>${esc(guid)}</guid>`)) throw new Error(`guid ${guid} is already in the feed`);
  const at = feedXml.indexOf("<item>");
  const i = at >= 0 ? feedXml.lastIndexOf("\n", at) + 1 : feedXml.indexOf("</channel>");
  if (i <= 0) throw new Error("feed has no <channel>");
  return feedXml.slice(0, i) + itemXml + "\n" + feedXml.slice(i);
}

function arg(name, args) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

function wrangler(args, opts = {}) {
  return execFileSync("npx", ["--yes", "wrangler@4", ...args], { stdio: ["ignore", "pipe", "inherit"], ...opts });
}

function probeDuration(file) {
  try {
    const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString();
    return Math.round(Number(out));
  } catch {
    return undefined;
  }
}

async function main(argv) {
  const show = arg("show", argv), mp3 = arg("mp3", argv), title = arg("title", argv), description = arg("description", argv);
  if (!show || !mp3 || !title || !description) throw new Error("need --show, --mp3, --title and --description");
  const art = arg("art", argv);
  const dry = argv.includes("--dry-run");
  const pubDate = arg("pubdate", argv) ? new Date(arg("pubdate", argv)) : new Date();
  const slug = arg("slug", argv) || slugify(title, pubDate);
  const key = (p) => `${BUCKET}/feeds/${show}/${p}`;

  const tmp = mkdtempSync(join(tmpdir(), "neon-publish-"));
  const feedFile = join(tmp, "feed.xml");
  wrangler(["r2", "object", "get", key("feed.xml"), "--remote", "--file", feedFile]);
  const feed = readFileSync(feedFile, "utf8");

  const item = buildItem({
    show, slug, title, description, pubDate,
    guid: arg("guid", argv) || `ep-${randomUUID()}`,
    length: statSync(mp3).size,
    duration: arg("duration", argv) || probeDuration(mp3),
    episode: arg("episode", argv) || nextEpisodeNumber(feed),
    artExt: art ? extname(art).toLowerCase() : undefined,
  });
  const updated = insertItem(feed, item, arg("guid", argv) || "");
  writeFileSync(feedFile, updated);
  console.log(item);
  if (dry) return console.log("\n--dry-run: nothing uploaded");

  // Media first, feed last, so the feed never points at a missing file.
  wrangler(["r2", "object", "put", key(`episodes/${slug}.mp3`), "--remote", "--file", mp3, "--content-type", "audio/mpeg"]);
  if (art) {
    const type = extname(art).toLowerCase() === ".png" ? "image/png" : extname(art).toLowerCase() === ".webp" ? "image/webp" : "image/jpeg";
    wrangler(["r2", "object", "put", key(`art/${slug}${extname(art).toLowerCase()}`), "--remote", "--file", art, "--content-type", type]);
  }
  wrangler(["r2", "object", "put", key("feed.xml"), "--remote", "--file", feedFile, "--content-type", "application/rss+xml; charset=utf-8"]);
  console.log(`\nPublished ${basename(mp3)} → ${SITE}/${show}/feed.xml`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
