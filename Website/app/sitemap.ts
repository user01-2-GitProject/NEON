import type { MetadataRoute } from "next";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { GENRES, isFiveWShow } from "@/lib/genres";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://needlesslyengineeredonlinenetwork.com";
const PUBLIC_PAGES = ["/", "/about", "/browse", "/live", "/privacy", "/terms", "/atlas", "/5w", "/plans", "/ask", "/forum"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = SITE_URL.replace(/\/+$/, "");
  const pages: MetadataRoute.Sitemap = PUBLIC_PAGES.map((path) => ({ url: `${base}${path}` }));

  try {
    const [shows, episodes] = await Promise.all([
      sql`
      select s.id, s.title, max(e.published_at) as latest_at
      from shows s left join episodes e on e.show_id = s.id and e.status = 'published'
      where s.is_active
      group by s.id
    ` as Promise<{ id: string; title: string; latest_at: string | null }[]>,
      sql`
      select e.id, e.published_at
      from episodes e join shows s on s.id = e.show_id
      where e.status = 'published' and s.is_active
    ` as Promise<{ id: string; published_at: string | null }[]>,
    ]);

    for (const genre of GENRES) {
      pages.push({ url: `${base}/${genre.slug}` });
    }
    for (const show of shows) {
      // The two retired 5W shows live at /5w. Today's 5W USA and 5W Global
      // have their own show pages, so they are listed like every other show.
      if (isFiveWShow(show.id)) continue;
      pages.push({
        url: `${base}/shows/${show.id}`,
        lastModified: show.latest_at ?? undefined,
      });
    }
    for (const episode of episodes) {
      pages.push({
        url: `${base}/episodes/${episode.id.toLowerCase()}`,
        lastModified: episode.published_at ?? undefined,
      });
    }
  } catch (error) {
    // A failed show/episode lookup degrades the sitemap to the base pages only —
    // crawlers keep getting a 200 with no show/episode URLs. Report it so a
    // database outage can't silently strip every show from search.
    sanitizeError(error, "sitemap");
  }

  return pages;
}
