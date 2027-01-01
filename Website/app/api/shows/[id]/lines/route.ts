import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { GET as readSetup, PUT as saveSetup } from "@/app/api/shows/[id]/spec/route";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { kokoroOpen } from "@/lib/kokoro";
import { machinesMayRead } from "@/lib/machine-jobs";
import { MODERATED_CHARS, moderate } from "@/lib/moderation";
import { LineError, changeLines, readLines, type LineChange } from "@/lib/show-lines";
import type { ShowSpec } from "@/lib/show-spec";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const MAX_BODY = 40_000;
const MAX_CHANGES = 40;
/** Another save can land between reading the setup and writing it back. */
const TRIES = 3;
const noStore = { "Cache-Control": "no-store" };

// Who may see and change a setup, the content check and the duplicate-name
// check all stay in one place: the setup route.
const ask = (req: Request, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  const key = req.headers.get("authorization");
  if (key) headers.set("authorization", key);
  const url = new URL(req.url);
  return new Request(new URL(`${url.pathname.replace(/\/lines$/, "/spec")}?format=json`, url), { ...init, headers });
};

async function load(req: Request, params: Params["params"]): Promise<{ spec: ShowSpec; etag: string } | Response> {
  const res = await readSetup(ask(req), { params });
  if (!res.ok) return res;
  return { spec: ((await res.json()) as { spec: ShowSpec }).spec, etag: res.headers.get("etag") ?? "" };
}

// Everything NEON chose for this show, as lines to change, like or dislike
// (docs/FOUR-QUESTIONS-CONTRACT.md, section 5).
export async function GET(req: Request, { params }: Params) {
  const now = await load(req, params);
  return now instanceof Response ? now : NextResponse.json({ groups: readLines(now.spec, await kokoroOpen(), await machinesMayRead((await params).id)) }, { headers: noStore });
}

function readChanges(raw: string): LineChange[] | null {
  try {
    const body = JSON.parse(raw) as { changes?: unknown } | null;
    if (!Array.isArray(body?.changes) || !body.changes.length || body.changes.length > MAX_CHANGES) return null;
    const out: LineChange[] = [];
    for (const c of body.changes as Record<string, unknown>[]) {
      if (!c || typeof c.key !== "string") return null;
      if (c.was !== undefined && typeof c.was !== "string") return null;
      if (c.value !== undefined && typeof c.value !== "string") return null;
      if (c.feeling !== undefined && c.feeling !== null && c.feeling !== "like" && c.feeling !== "dislike") return null;
      if (c.value === undefined && c.feeling === undefined) return null;
      out.push({ key: c.key, was: c.was, value: c.value, feeling: c.feeling } as LineChange);
    }
    return out;
  } catch {
    return null;
  }
}

export async function PATCH(req: Request, { params }: Params) {
  const raw = await req.text();
  const changes = raw.length > MAX_BODY ? null : readChanges(raw);
  if (!changes) return NextResponse.json({ error: "That change didn't come through right. Try again." }, { status: 400 });

  const kokoro = await kokoroOpen();
  const machines = await machinesMayRead((await params).id);
  for (let attempt = 1; ; attempt++) {
    const now = await load(req, params);
    if (now instanceof Response) return now;
    let spec: ShowSpec;
    try {
      spec = changeLines(now.spec, changes, kokoro, machines);
    } catch (err) {
      if (!(err instanceof LineError)) throw err;
      // The latest lines go along, so the page can show them without reloading.
      return NextResponse.json(
        { error: err.message, code: err.code, key: err.key, ...(err.code === "value" ? {} : { groups: readLines(now.spec, kokoro, machines) }) },
        { status: err.code === "value" ? 400 : 409 },
      );
    }
    // The setup route's content check reads the start of a setup. In a long one
    // the changed line can be further down, so it's checked on its own.
    if (attempt === 1 && JSON.stringify(spec).length > MODERATED_CHARS && changes.some((c) => c.value)) {
      const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
      if (!(caller?.role === "owner" && caller.ownerApproved)) {
        const checked = await moderate({ text: changes.map((c) => c.value ?? "").join("\n") });
        if (!checked.ok) return NextResponse.json({ error: checked.reason }, { status: 422 });
      }
    }
    const res = await saveSetup(ask(req, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": now.etag },
      body: JSON.stringify({ spec }),
    }), { params });
    if (res.status === 412 && attempt < TRIES) continue;
    if (!res.ok) return res;
    return NextResponse.json({ groups: readLines(spec, kokoro, machines) }, { headers: noStore });
  }
}
