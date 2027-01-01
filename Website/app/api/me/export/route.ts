import { NextResponse } from "next/server";
import { exportAccount } from "@/lib/account-export";
import { sql } from "@/lib/db";
import { createLimiter, tooManyResponseInit } from "@/lib/rate-limit";
import { requireWebsiteCaller } from "@/lib/website-caller";
import { captureServerException } from "@/sentry.server.config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createLimiter("AUTH_RATE_LIMIT");

export async function GET(req: Request) {
  const caller = await requireWebsiteCaller(req);
  if (caller instanceof NextResponse) return caller;
  const hit = await limiter.hit(`export:${caller.userId}`);
  if (!hit.ok) return NextResponse.json({ error: "Too many downloads. Wait a minute." }, tooManyResponseInit(hit.retryAfterSeconds));
  const parts = exportAccount(sql, caller.userId, caller.email);
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await parts.next();
        if (done) controller.close();
        else controller.enqueue(enc.encode(value));
      } catch (e) {
        // Break the download off, so half a file never looks like a whole one.
        captureServerException(e, "data download");
        controller.error(e);
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="neon-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
