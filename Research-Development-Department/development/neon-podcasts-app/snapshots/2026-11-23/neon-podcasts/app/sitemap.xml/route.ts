import { sql } from "@/lib/db";
import type { Show } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const origin = process.env.NEXT_PUBLIC_APP_URL || "https://neon-podcasts.vercel.app";

  const shows = (await sql`
    select id, rss_token, updated_at, created_at
    from shows
    where is_public = true
  `) as (Show & { updated_at: string; created_at: string })[];

  const showUrls = shows.map((show) => {
    const lastmod = show.updated_at || show.created_at;
    return `  <url>
    <loc>${origin}/p/${show.id}</loc>
    <lastmod>${new Date(lastmod).toISOString()}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`;
  });

  const staticUrls = [
    `  <url>
    <loc>${origin}/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>`,
  ];

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${staticUrls.join("\n")}
${showUrls.join("\n")}
</urlset>`;

  return new Response(sitemap, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}