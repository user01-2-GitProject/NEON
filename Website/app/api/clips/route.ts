import { NextResponse } from "next/server";
import { addClip, CLIP_MAX_BYTES } from "@/lib/clips";
import { sql } from "@/lib/db";
import { LiveError } from "@/lib/live";
import { liveRoute } from "@/lib/live-http";
import { replayBucket } from "@/lib/live-replays";

export const runtime = "nodejs";

// Owners only: put a finished clip on the home page. The body is the mp4 itself;
// ?episode= says what it was cut from, or ?title= names a video made somewhere else.
export async function POST(req: Request) {
  return liveRoute(req, { ownerOnly: true }, async (caller) => {
    if (Number(req.headers.get("content-length")) > CLIP_MAX_BYTES) throw new LiveError("That clip is too big. The most is 40 MB.", 413);
    const asked = new URL(req.url).searchParams;
    const clip = await addClip(sql, await replayBucket(), caller, { episodeId: asked.get("episode"), title: asked.get("title") }, new Uint8Array(await req.arrayBuffer()));
    return NextResponse.json(clip, { status: 201 });
  });
}
