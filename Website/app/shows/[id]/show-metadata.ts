import type { Metadata } from "next";
import { artworkPath } from "@/lib/cover";

// Descriptions from the archived static site's show pages
// (Archive/old-website-site/shows/*/index.html), used only when a show row has
// no description of its own. Keyed by a normalised title.
const LEGACY_DESCRIPTIONS: Record<string, string> = {
  "district daily dose":
    "District Daily Dose is a daily, numbers-forward Washington, D.C. sports podcast covering football, basketball, hockey, and baseball.",
  "501 diamond hands":
    "5:01 Diamond Hands is a weekday markets podcast covering investing, business, market mechanics, meme culture, and GameStop at 5:01 AM and PM ET.",
  "4 season parenting":
    "4 Season Parenting is NEON’s field-trip show for families with kids six to eight: every trip planned twice — the dad’s frank version and Ellen’s version with every worry answered.",
  "never hurt a fly":
    "Never Hurt a Fly is NEON’s true-crime podcast, hosted by Charles. Each episode tells one case from the record — the victim’s life first, then the crime and the investigation.",
  "rarely make history":
    "Rarely Make History is a weekend women’s history podcast about the choices, work, and resistance that changed the world.",
  "the going rate":
    "The Going Rate is a prices podcast from NEON comparing what everyday things cost coast to coast — gas, cigarettes, milk, eggs, and the rest of the basket, place by place.",
};

export const DEFAULT_SHOW_DESCRIPTION = "A podcast on NEON Podcasts.";

export function normaliseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\bfour\b/g, "4")
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function showDescription(show: { title: string; description?: string | null }): string {
  const own = show.description?.trim();
  if (own) return own.length > 300 ? `${own.slice(0, 297).trimEnd()}…` : own;
  return LEGACY_DESCRIPTIONS[normaliseTitle(show.title)] ?? DEFAULT_SHOW_DESCRIPTION;
}

export function showMetadata(
  show: { id: string; title: string; description?: string | null; image_url?: string | null } | undefined,
): Metadata {
  if (!show) return { title: "Show not found · NEON Podcasts" };
  const title = `${show.title} · NEON Podcasts`;
  const description = showDescription(show);
  const image = artworkPath(show);
  return {
    title,
    description,
    alternates: { canonical: `/shows/${show.id}` },
    openGraph: {
      type: "website",
      title,
      description,
      url: `/shows/${show.id}`,
      images: [{ url: image, alt: `${show.title} artwork` }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
