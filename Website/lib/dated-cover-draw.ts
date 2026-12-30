// Draws a dated cover and gives it to the episodes waiting for one
// (lib/dated-cover.ts says which shows). Everything runs on our own server
// from files in public/dated-covers, so a cover costs nothing to make.
import { createElement } from "react";
import { ImageResponse } from "next/og";
import { decode as decodePng } from "fast-png";
import { encode as encodeJpeg } from "jpeg-js";
import { toRgba } from "@/lib/cover-generate";
import { DATED_COVERS, DATED_COVERS_DUE_SQL, coverDate, type DatedCover, type DatedCoverDue } from "@/lib/dated-cover";
import { episodeArtPath } from "@/lib/episode-art";
import type { StorageProvider } from "@/lib/storage";

export type ReadAsset = (path: string) => Promise<Uint8Array>;
type AssetsBinding = { fetch(req: Request | string): Promise<Response> };

const FONT = "/dated-covers/playfair-display-700.woff";
const STRIP_HEIGHT = 120;
const CREAM = "#f3e6cb";

/** A file from public/: the site's own assets on Cloudflare, the disk locally. */
export async function readPublicFile(path: string): Promise<Uint8Array> {
  let assets: AssetsBinding | undefined;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    assets = (env as unknown as { ASSETS?: AssetsBinding }).ASSETS;
  } catch {
    // Not on Cloudflare (local dev, tests).
  }
  if (assets) {
    const res = await assets.fetch(`https://assets.local${path}`);
    if (!res.ok) throw new Error(`${path} is missing from the site's files (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  }
  const { readFile } = await import("node:fs/promises");
  return new Uint8Array(await readFile(`${process.cwd()}/public${path}`));
}

/** The date alone, cream with a soft shadow, on a see-through strip. */
async function drawDate(cover: DatedCover, text: string, font: Uint8Array) {
  const image = new ImageResponse(
    createElement(
      "div",
      {
        style: {
          width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
          whiteSpace: "nowrap", fontFamily: "Playfair Display", fontSize: cover.fontSize, letterSpacing: 3,
          color: CREAM, textShadow: "2px 3px 3px rgba(0,0,0,0.75)",
        },
      },
      text,
    ),
    {
      width: cover.width, height: STRIP_HEIGHT,
      fonts: [{ name: "Playfair Display", data: Buffer.from(font), weight: 700, style: "normal" }],
    },
  );
  return decodePng(new Uint8Array(await image.arrayBuffer()));
}

/** The finished cover: a 1400 px square JPG, which Apple accepts as episode art. */
export async function drawDatedCover(cover: DatedCover, text: string, read: ReadAsset = readPublicFile): Promise<Buffer> {
  const [template, font] = await Promise.all([read(cover.template), read(FONT)]);
  const base = toRgba(template);
  const date = await drawDate(cover, text, font);
  const left = Math.round(cover.x - date.width / 2);
  const top = Math.round(cover.y - date.height / 2);
  for (let y = 0; y < date.height; y++) {
    for (let x = 0; x < date.width; x++) {
      const from = (y * date.width + x) * 4;
      const alpha = date.data[from + 3] / 255;
      if (!alpha) continue;
      const to = ((top + y) * base.width + left + x) * 4;
      for (let k = 0; k < 3; k++) base.data[to + k] = Math.round(date.data[from + k] * alpha + base.data[to + k] * (1 - alpha));
    }
  }
  return Buffer.from(encodeJpeg({ width: base.width, height: base.height, data: base.data }, 90).data);
}

type Db = ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>) & { query(text: string): Promise<unknown[]> };
type ArtStore = Pick<StorageProvider, "putEpisodeArt" | "deleteEpisodeArt">;

/** Gives every waiting episode its cover. One that fails is tried again a
 * minute later and never holds up the others, or the episode itself. */
export async function stampDatedCovers(db: Db, storage: ArtStore, draw: typeof drawDatedCover = drawDatedCover) {
  const due = (await db.query(DATED_COVERS_DUE_SQL)) as DatedCoverDue[];
  const stamped: string[] = [];
  const failed: string[] = [];
  for (const episode of due) {
    try {
      const bytes = await draw(DATED_COVERS[episode.show_id], coverDate(episode.airs_at, episode.timezone));
      const version = crypto.randomUUID().replaceAll("-", "");
      await storage.putEpisodeArt(version, bytes, "image/jpeg");
      // Somebody may have uploaded a picture meanwhile: theirs stays.
      const saved = await db`
        update episodes set image_url = ${episodeArtPath(episode.id, version)}
        where id = ${episode.id} and image_url is null returning id
      `;
      if (saved.length) stamped.push(episode.id);
      else await storage.deleteEpisodeArt(version);
    } catch (err) {
      console.error(`[dated-cover] ${episode.id}: ${err instanceof Error ? err.message : String(err)}`);
      failed.push(episode.id);
    }
  }
  return { stamped, failed };
}
