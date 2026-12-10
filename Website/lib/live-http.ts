import { NextResponse } from "next/server";
import { requireCaller } from "@/lib/require-caller";
import { type Caller } from "@/lib/current-user";
import { LiveError, UUID_RE, isLiveOwner } from "@/lib/live";

// Shared plumbing for /api/live/* route handlers: resolve the caller from the
// cookie session or bearer token, and turn LiveError into a JSON response.
export async function liveRoute(
  req: Request,
  opts: { sessionId?: string; ownerOnly?: boolean },
  handler: (caller: Caller) => Promise<Response>,
): Promise<Response> {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  // Middleware already gates owner routes; this keeps the handler safe on its own.
  if (opts.ownerOnly && !isLiveOwner(caller)) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  if (opts.sessionId !== undefined && !UUID_RE.test(opts.sessionId)) {
    return NextResponse.json({ error: "We couldn't find that live show." }, { status: 404 });
  }
  try {
    return await handler(caller);
  } catch (err) {
    if (err instanceof LiveError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
