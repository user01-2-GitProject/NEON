// Fresh-start seed for D1: the network shows and their episodes, read from
// the public RSS feeds on the old "neon-feeds" Pages site, plus a local copy
// of every feed, MP3 and artwork file for upload to R2 (feeds/<show>/...).
//
// Usage (on a machine that can reach neon.pawating.com):
//   node --import tsx scripts/seed-from-feeds.ts [outDir]
// Then:
//   bash <outDir>/upload.sh      # wrangler r2 object put ... (remote)
//   npx wrangler d1 execute neon --remote --file <outDir>/seed.sql
//
// Idempotent: show ids derive from the slug and episode ids from the GUID, and
// every insert is "insert or replace".
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { LEGACY_FEED_UPSTREAM, LEGACY_SHOWS, PUBLIC_SITE_ORIGIN } from "../lib/legacy-feeds";

export type FeedItem = {
  guid: string;
  title: string;
  description: string;
  pubDate: string | null;
  enclosureUrl: string | null;
  enclosureType: string | null;
  enclosureLength: number | null;
  durationSeconds: number | null;
  imageUrl: string | null;
};
export type Feed = { title: string; description: string; imageUrl: string | null; items: FeedItem[] };

const decode = (s: string) =>
  s
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&")
    .trim();

function tag(xml: string, name: string): string | null {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return m ? decode(m[1]) : null;
}
function attr(xml: string, name: string, a: string): string | null {
  const m = new RegExp(`<${name}\\b[^>]*\\b${a}="([^"]*)"`, "i").exec(xml);
  return m ? decode(m[1]) : null;
}

export function parseDuration(v: string | null): number | null {
  if (!v) return null;
  if (/^\d+$/.test(v)) return Number(v);
  const parts = v.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

export function parseFeed(xml: string): Feed {
  const channel = xml.split(/<item[\s>]/i)[0];
  const items = [...xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)].map(([, body]) => {
    const enclosureUrl = attr(body, "enclosure", "url");
    const length = attr(body, "enclosure", "length");
    const pub = tag(body, "pubDate");
    const when = pub ? new Date(pub) : null;
    return {
      guid: tag(body, "guid") || enclosureUrl || tag(body, "title") || "",
      title: tag(body, "title") || "Untitled episode",
      description: tag(body, "description") || tag(body, "itunes:summary") || "",
      pubDate: when && !Number.isNaN(when.getTime()) ? when.toISOString() : null,
      enclosureUrl,
      enclosureType: attr(body, "enclosure", "type"),
      enclosureLength: length && /^\d+$/.test(length) ? Number(length) : null,
      durationSeconds: parseDuration(tag(body, "itunes:duration")),
      imageUrl: attr(body, "itunes:image", "href"),
    };
  });
  return {
    title: tag(channel, "title") || "",
    description: tag(channel, "description") || tag(channel, "itunes:summary") || "",
    imageUrl: attr(channel, "itunes:image", "href") || tag(tag(channel, "image") || "", "url"),
    items,
  };
}

/** UUID-shaped id derived from text, so re-running the seed updates the same rows. */
export function stableId(text: string): string {
  const h = createHash("sha256").update(text).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** /<show>/... path for a URL on either the old or the new host, else null. */
export function localPath(url: string | null, show: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!u.pathname.startsWith(`/${show}/`)) return null;
    return u.pathname;
  } catch {
    return null;
  }
}

const q = (v: unknown) => (v === null || v === undefined ? "null" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

export function seedSql(show: string, feed: Feed): string {
  const showId = stableId(`show:${show}`);
  const lines = [
    `insert or replace into shows (id, user_id, title, description, cadence, narration_mode, is_public, is_active, is_official, image_url, slug, feed_url, rss_token)
values (${q(showId)}, null, ${q(feed.title || show)}, ${q(feed.description)}, 'manual', 'external', 1, 1, 1, ${q(localPath(feed.imageUrl, show) ?? feed.imageUrl)}, ${q(show)}, ${q(`/${show}/feed.xml`)}, ${q(stableId(`rss:${show}`).replace(/-/g, ""))});`,
  ];
  for (const item of feed.items) {
    // Absolute, on our own domain, so the mobile app can play it as-is.
    const local = localPath(item.enclosureUrl, show);
    const audio = local ? `${PUBLIC_SITE_ORIGIN}${local}` : item.enclosureUrl;
    lines.push(`insert or replace into episodes (id, show_id, title, show_notes, audio_url, duration_seconds, byte_size, audio_content_type, status, published_at, created_at, is_official, guid, image_url)
values (${q(stableId(`episode:${show}:${item.guid}`))}, ${q(showId)}, ${q(item.title)}, ${q(item.description)}, ${q(audio)}, ${q(item.durationSeconds)}, ${q(item.enclosureLength)}, ${q(item.enclosureType || "audio/mpeg")}, 'published', ${q(item.pubDate)}, ${q(item.pubDate ?? new Date().toISOString())}, 1, ${q(item.guid)}, ${q(localPath(item.imageUrl, show) ?? item.imageUrl)});`);
  }
  return lines.join("\n");
}

async function download(url: string, file: string): Promise<{ type: string } | null> {
  const res = await fetch(url);
  if (!res.ok) return null;
  const type = res.headers.get("content-type") || "application/octet-stream";
  if (/text\/html/i.test(type)) return null; // Pages HTML fallback, not a file
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return { type };
}

async function main() {
  const out = process.argv[2] || "feeds-copy";
  const sql: string[] = [];
  const uploads: string[] = ["#!/usr/bin/env bash", "set -euo pipefail", `cd "$(dirname "$0")"`];
  const report: string[] = [];
  for (const show of LEGACY_SHOWS) {
    const url = `${LEGACY_FEED_UPSTREAM}/${show}/feed.xml`;
    const res = await fetch(url);
    const xml = res.ok ? await res.text() : "";
    if (!/<rss[\s>]/.test(xml.slice(0, 2000))) {
      report.push(`${show}: no feed (skipped)`);
      continue;
    }
    const feed = parseFeed(xml);
    sql.push(seedSql(show, feed));
    const files = new Map<string, string>([[`/${show}/feed.xml`, url]]);
    for (const u of [feed.imageUrl, ...feed.items.flatMap((i) => [i.enclosureUrl, i.imageUrl])]) {
      const p = localPath(u, show);
      if (p) files.set(p, `${LEGACY_FEED_UPSTREAM}${p}`);
    }
    let copied = 0;
    const missing: string[] = [];
    for (const [path, src] of files) {
      const file = join(out, "files", path);
      const got = path.endsWith("/feed.xml")
        ? (mkdirSync(dirname(file), { recursive: true }), writeFileSync(file, xml), { type: "application/xml; charset=utf-8" })
        : await download(src, file);
      if (!got) {
        missing.push(path);
        continue;
      }
      copied++;
      uploads.push(`npx wrangler r2 object put ${JSON.stringify(`neon-audio/feeds${path}`)} --file ${JSON.stringify(`files${path}`)} --content-type ${JSON.stringify(got.type)} --remote`);
    }
    report.push(`${show}: "${feed.title}", ${feed.items.length} episodes, ${copied} files copied${missing.length ? `, missing: ${missing.join(", ")}` : ""}`);
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "seed.sql"), sql.join("\n\n") + "\n");
  writeFileSync(join(out, "upload.sh"), uploads.join("\n") + "\n", { mode: 0o755 });
  writeFileSync(join(out, "report.txt"), report.join("\n") + "\n");
  console.log(report.join("\n"));
}

if (process.argv[1] && /seed-from-feeds\.ts$/.test(process.argv[1])) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
