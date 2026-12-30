import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { publicAudioPath } from "@/lib/catalog";
import { shareArtPath } from "@/lib/share-links";
import { episodeVersion, upNext } from "@/lib/sharing";
import type { Track } from "@/lib/player-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What plays after this episode, ready for the player (lib/player-store.ts). Published episodes only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const episodes = (await upNext(sql, id)).map((e): Track => ({
      id: e.id,
      src: publicAudioPath(e.audio_url, e.rss_token) ?? "",
      title: e.title,
      showTitle: e.show_title,
      art: shareArtPath("episode", e.id, "square", episodeVersion(e)),
      seconds: e.duration_seconds,
    })).filter((track) => track.src);
    return NextResponse.json({ episodes }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err, "up next") }, { status: 500 });
  }
}
