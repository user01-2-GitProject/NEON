import { ImageResponse } from "next/og";
import { artworkVersion } from "@/lib/episode-art";
import { getStorage } from "@/lib/storage";
import { sql } from "@/lib/db";
import { coverFontSize, coverPalette } from "@/lib/cover";
import { readPublicFile } from "@/lib/dated-cover-draw";
import { uploadedCover } from "@/lib/uploaded-cover";

export const runtime = "nodejs";

const FONT = "/dated-covers/playfair-display-700.woff"; // NEON's heading font, from the site's own files.
const SIZE = 1400; // Apple Podcasts wants a square between 1400 and 3000 px.

type Params = { params: Promise<{ id: string }> };

// A show's cover (public, like the feed that points at it): the picture an
// owner uploaded, or else one drawn from the show's name.
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  if (new URL(req.url).searchParams.has("episode")) {
    const [row] = await sql`select default_episode_art_url from shows where id = ${id}`;
    const version = artworkVersion(row?.default_episode_art_url);
    if (!version) return new Response("Not found", { status: 404 });
    const art = await getStorage().getEpisodeArt(version);
    if (!art) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(art.bytes), {
      headers: {
        "Content-Type": art.contentType,
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  const rows = (await sql`select id, title, is_official from shows where id = ${id}`) as { id: string; title: string; is_official: boolean | number | null }[];
  const show = rows[0];
  if (!show) return new Response("Not found", { status: 404 });

  // A cover an owner uploaded wins over the generated one.
  const uploaded = await uploadedCover(sql, id);
  if (uploaded) {
    const { bytes } = uploaded;
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": uploaded.contentType,
        "Content-Length": String(bytes.length),
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const p = coverPalette(show.id);
  const title = show.title.trim() || "Untitled show";
  const fontSize = coverFontSize(title);
  const font = await readPublicFile(FONT);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 110,
          background: `linear-gradient(${p.angle}deg, ${p.from}, ${p.to})`,
          color: "#ffffff",
          fontFamily: "Playfair Display",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            right: -260,
            top: -260,
            width: 900,
            height: 900,
            borderRadius: 900,
            border: `40px solid ${p.glow}`,
            opacity: 0.35,
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: -180,
            bottom: -320,
            width: 700,
            height: 700,
            borderRadius: 700,
            background: p.glow,
            opacity: 0.18,
            display: "flex",
          }}
        />
        <div style={{ display: "flex", fontSize: 56, letterSpacing: 18, fontWeight: 700, color: p.glow }}>{show.is_official ? "NEON" : ""}</div>
        <div
          style={{
            display: "flex",
            fontSize,
            lineHeight: 1.05,
            fontWeight: 700,
            textShadow: `0 0 40px ${p.glow}`,
          }}
        >
          {title}
        </div>
        <div style={{ display: "flex", height: 16, width: 360, background: p.glow, borderRadius: 8 }} />
      </div>
    ),
    {
      width: SIZE,
      height: SIZE,
      fonts: [{ name: "Playfair Display", data: Buffer.from(font), weight: 700, style: "normal" }],
      headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" },
    },
  );
}
