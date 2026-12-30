// The pictures that travel with a shared link: a 1200 x 630 card with the
// cover, the show and the title (the size the big apps ask for), and a small
// square cover for the players. Covers are up to 4 MB as uploaded, far too
// heavy for a player on somebody else's page.
import { createElement as h } from "react";
import { ImageResponse } from "next/og";
import { decode as decodePng } from "fast-png";
import { encode as encodeJpeg } from "jpeg-js";
import { coverFontSize, coverPalette } from "@/lib/cover";
import { toRgba } from "@/lib/cover-generate";
import { imageInfo } from "@/lib/cover-upload";
import { readPublicFile, type ReadAsset } from "@/lib/dated-cover-draw";
import type { sql } from "@/lib/db";
import { artworkVersion, episodeArtwork } from "@/lib/episode-art";
import type { StorageProvider } from "@/lib/storage";
import { uploadedCover } from "@/lib/uploaded-cover";

export const CARD = { width: 1200, height: 630 };
export const SQUARE = 480;
const FONT = "/dated-covers/playfair-display-700.woff";
const LOGO = "/icon-192.png";

export type ArtRow = {
  show_id: string;
  show_title: string;
  show_image_url: string | null;
  default_episode_art_url: string | null;
  /** Set for an episode. */
  id?: string;
  title?: string;
  image_url?: string | null;
};

const jpeg = (width: number, height: number, data: Uint8Array) => Buffer.from(encodeJpeg({ width, height, data }, 84).data);

/** The cover the website shows: the episode's picture, its show's usual episode
 * picture, then the show's own. Null when the show has only the drawn one. */
export async function coverBytes(db: typeof sql, storage: Pick<StorageProvider, "getEpisodeArt">, row: ArtRow): Promise<Uint8Array | null> {
  const own = row.id ? episodeArtwork({ id: row.id, image_url: row.image_url }) : null;
  const stored = [
    own && (artworkVersion(own) ?? row.id),
    row.id && artworkVersion(row.default_episode_art_url),
    artworkVersion(row.show_image_url),
  ];
  for (const key of stored) {
    if (!key) continue;
    const art = await storage.getEpisodeArt(key).catch(() => null);
    if (art) return art.bytes;
  }
  return (await uploadedCover(db, row.show_id))?.bytes ?? null;
}

type ImagesBinding = {
  input(stream: ReadableStream<Uint8Array>): {
    transform(options: { width: number; height: number; fit: "cover" }): {
      output(options: { format: "image/jpeg"; quality: number }): Promise<{ response(): Response }>;
    };
  };
};

/** Cloudflare's own picture resizer. Free up to 5,000 a month, and past that it
 * refuses instead of charging. Not there in tests and `next dev`. */
async function cloudflareImages(): Promise<ImagesBinding | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return (env as unknown as { COVER_IMAGES?: ImagesBinding }).COVER_IMAGES ?? null;
  } catch {
    return null;
  }
}

/** Biggest cover unpacked here. A 3000 px one needs more memory than the website's server has. */
const MAX_PIXELS = 2048 * 2048;

/** The middle square of a picture at `size`, each pixel the average of the ones it covers. */
export function shrinkSquare(bytes: Uint8Array, size: number): Uint8Array {
  const info = imageInfo(Buffer.from(bytes));
  if (!info || info.width * info.height > MAX_PIXELS) throw new Error("This cover is too big to make small here.");
  const src = toRgba(bytes);
  const side = Math.min(src.width, src.height);
  const left = Math.floor((src.width - side) / 2);
  const top = Math.floor((src.height - side) / 2);
  const out = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    const y0 = top + Math.floor((y * side) / size);
    const y1 = Math.max(y0 + 1, top + Math.floor(((y + 1) * side) / size));
    for (let x = 0; x < size; x++) {
      const x0 = left + Math.floor((x * side) / size);
      const x1 = Math.max(x0 + 1, left + Math.floor(((x + 1) * side) / size));
      let r = 0, g = 0, b = 0;
      for (let sy = y0; sy < y1; sy++) for (let i = (sy * src.width + x0) * 4, end = i + (x1 - x0) * 4; i < end; i += 4) { r += src.data[i]; g += src.data[i + 1]; b += src.data[i + 2]; }
      const n = (y1 - y0) * (x1 - x0);
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
    }
  }
  return out;
}

/** A small square JPG of a cover. */
export async function drawSquare(cover: Uint8Array, size = SQUARE, images: ImagesBinding | null | undefined = undefined): Promise<Uint8Array> {
  const resizer = images === undefined ? await cloudflareImages() : images;
  if (resizer) {
    try {
      const made = await resizer.input(new Blob([new Uint8Array(cover)]).stream()).transform({ width: size, height: size, fit: "cover" }).output({ format: "image/jpeg", quality: 84 });
      const res = made.response();
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
    } catch {
      // Over the free allowance, or a picture it can't read: try it here.
    }
  }
  return jpeg(size, size, shrinkSquare(cover, size));
}

const titleSize = (text: string) => (text.length <= 28 ? 68 : text.length <= 52 ? 58 : text.length <= 90 ? 48 : 40);
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** Cover on the left; show name in gold, episode title in cream and NEON on the right. */
export async function drawCard(row: ArtRow, cover: Uint8Array | null, read: ReadAsset = readPublicFile): Promise<Buffer> {
  const [font, logo] = await Promise.all([read(FONT), read(LOGO)]);
  const side = CARD.height;
  const palette = coverPalette(row.show_id);
  const title = clip(row.title ?? row.show_title, 130);
  const text = (style: Record<string, unknown>, value: string) => h("div", { style: { display: "flex", ...style } }, value);
  const image = new ImageResponse(
    h("div", { style: { width: "100%", height: "100%", display: "flex", fontFamily: "Playfair Display", background: "linear-gradient(160deg, #1E3D4D, #0F2835)" } },
      h("div", { style: { width: side, height: side, display: "flex", alignItems: "center", padding: 56, background: `linear-gradient(${palette.angle}deg, ${palette.from}, ${palette.to})`, color: "#F9F2E2", fontSize: coverFontSize(row.show_title) * 0.42, lineHeight: 1.05 } }, cover ? "" : row.show_title),
      h("div", { style: { width: CARD.width - side, height: side, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "52px 44px 44px", borderLeft: "3px solid #A8895E" } },
        h("div", { style: { display: "flex", flexDirection: "column" } },
          ...(row.title ? [text({ color: "#D9C79A", fontSize: 34, marginBottom: 18 }, clip(row.show_title, 60))] : []),
          text({ color: row.title ? "#F9F2E2" : "#D9C79A", fontSize: titleSize(title), lineHeight: 1.12 }, title)),
        h("div", { style: { display: "flex", alignItems: "center", gap: 18, color: "#D9C79A", fontSize: 30, letterSpacing: 6 } },
          h("img", { src: `data:image/png;base64,${Buffer.from(logo).toString("base64")}`, width: 64, height: 64 }), "NEON"))),
    { ...CARD, fonts: [{ name: "Playfair Display", data: Buffer.from(font), weight: 700, style: "normal" }] },
  );
  const png = decodePng(new Uint8Array(await image.arrayBuffer()));
  const card = toRgbaFrom(png);
  if (cover) {
    const small = toRgba(await drawSquare(cover, side)).data;
    for (let y = 0; y < side; y++) card.set(small.subarray(y * side * 4, (y + 1) * side * 4), y * CARD.width * 4);
  }
  return jpeg(CARD.width, CARD.height, card);
}

function toRgbaFrom(png: ReturnType<typeof decodePng>): Uint8Array {
  if (png.channels === 4) return new Uint8Array(png.data);
  const out = new Uint8Array(png.width * png.height * 4).fill(255);
  for (let i = 0, j = 0; i < out.length; i += 4, j += png.channels) for (let k = 0; k < 3; k++) out[i + k] = png.data[j + k];
  return out;
}
