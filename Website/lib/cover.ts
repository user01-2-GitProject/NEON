// Free, generated cover art: every show gets one made from its name, so no
// borrowed images. Owners can upload their own (lib/cover-upload.ts). Pure helpers; the PNG is drawn by
// app/art/[id]/route.tsx.

import { isTrustedArtworkUrl } from "@/lib/show-image";
import { isUploadedCoverPath } from "@/lib/cover-upload";

export interface CoverPalette {
  from: string;
  to: string;
  glow: string;
  angle: number;
}

const PALETTES: [string, string, string][] = [
  ["#12002b", "#3b0a6b", "#ff2bd6"],
  ["#001b2e", "#004e7a", "#00e5ff"],
  ["#1a0010", "#5c0030", "#ff5c8a"],
  ["#06140a", "#0f4d2a", "#39ff88"],
  ["#1c0f00", "#6b3a00", "#ffb020"],
  ["#0b0b2b", "#2a1f7a", "#8a7dff"],
  ["#00151a", "#00584f", "#2bffd5"],
  ["#1a0505", "#6b0f0f", "#ff4d3d"],
];

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function coverPalette(seed: string): CoverPalette {
  const h = hashString(seed);
  const [from, to, glow] = PALETTES[h % PALETTES.length];
  return { from, to, glow, angle: 90 + (h % 180) };
}

// Letter widths of Playfair Display Bold, in ems, rounded up. A letter that
// isn't listed counts as a wide one.
const WIDTHS: [string, number][] = [
  [" .,:;!'’‘ijl", 0.33], ["ftrJI1sz", 0.48], ["aceghkvxybdnopquéèêëáàâäíìîïóòôöúùûüñç023456789?-", 0.62],
  ["ABEFLPSTVXYZCDGHKNOQRUwÉÈÀÁÑÖÜ–", 0.8], ["mMW&—", 0.97],
];
const EMS = new Map(WIDTHS.flatMap(([letters, em]) => [...letters].map((c) => [c, em] as const)));
const ems = (text: string) => [...text].reduce((sum, c) => sum + (EMS.get(c) ?? 1), 0);

const COVER_TEXT = { width: 1180, height: 980, lineHeight: 1.05 };

// Font size that keeps the title inside the square at 1400px: the longest word
// fits on one line, and all the lines fit between the name tag and the bar.
export function coverFontSize(title: string): number {
  const words = title.trim().split(/\s+/);
  for (let size = 200; size > 40; size -= 4) {
    let lines = 1;
    let line = 0;
    let fits = true;
    for (const word of words) {
      const w = ems(word) * size;
      if (w > COVER_TEXT.width) fits = false;
      const next = line ? line + EMS.get(" ")! * size + w : w;
      if (next > COVER_TEXT.width) { lines += 1; line = w; } else line = next;
    }
    if (fits && lines * size * COVER_TEXT.lineHeight <= COVER_TEXT.height) return size;
  }
  return 40;
}

// Goes into the address of every generated cover, so a change to how they are
// drawn reaches the pages and feeds that keep a copy. Raise it with the look.
const COVER_LOOK = "playfair-1";

// Where a show's artwork lives: its own image if set, otherwise its generated
// cover. The version changes with the title and the look, so caches pick up both.
// Only links on NEON's own sites are used; anything else stored earlier falls
// back to the free cover, so no outside picture reaches a public feed.
// A cover an owner uploaded is served by /art/[id] itself.
export function artworkPath(show: { id: string; title: string; image_url?: string | null }): string {
  if (isTrustedArtworkUrl(show.image_url) || isUploadedCoverPath(show.id, show.image_url)) return show.image_url as string;
  return `/art/${show.id}?v=${hashString(`${show.title}|${COVER_LOOK}`).toString(36)}`;
}
