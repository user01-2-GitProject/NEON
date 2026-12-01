import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const origin = process.env.NEXT_PUBLIC_APP_URL || "https://neon-podcasts.vercel.app";

  const robots = `# NEON Podcasts - robots.txt
User-agent: *
Allow: /p/
Allow: /feed/
Disallow: /shows/
Disallow: /settings/
Disallow: /live/
Disallow: /login/
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`;

  return new NextResponse(robots, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=86400",
    },
  });
}