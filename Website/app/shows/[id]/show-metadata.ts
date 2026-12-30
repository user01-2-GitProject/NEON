import type { Metadata } from "next";
import { playerLink, shareArtPath } from "@/lib/share-links";
import { showVersion } from "@/lib/sharing";
import { normaliseTitle } from "@/lib/show-title";
export { normaliseTitle } from "@/lib/show-title";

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

export function showDescription(show: { title: string; description?: string | null }): string {
  const own = show.description?.trim();
  if (own) return own.length > 300 ? `${own.slice(0, 297).trimEnd()}…` : own;
  return LEGACY_DESCRIPTIONS[normaliseTitle(show.title)] ?? DEFAULT_SHOW_DESCRIPTION;
}

export function showMetadata(
  show: { id: string; title: string; description?: string | null; image_url?: string | null; is_active?: boolean } | undefined,
): Metadata {
  if (!show) return { title: "Show not found · NEON Podcasts" };
  // A hidden show's name stays out of link previews, even for its maker.
  if (show.is_active === false) return { title: "Hidden show · NEON Podcasts", robots: { index: false } };
  const title = `${show.title} · NEON Podcasts`;
  const description = showDescription(show);
  const version = showVersion({ show_id: show.id, show_title: show.title, show_image_url: show.image_url ?? null });
  const card = { url: shareArtPath("show", show.id, "card", version), width: 1200, height: 630, alt: `${show.title} artwork` };
  return {
    title,
    description,
    alternates: { canonical: `/shows/${show.id}`, types: playerLink("show", show.id) },
    openGraph: {
      type: "website",
      siteName: "NEON",
      title,
      description,
      url: `/shows/${show.id}`,
      images: [card],
    },
    twitter: { card: "summary_large_image", title, description, images: [card] },
  };
}
