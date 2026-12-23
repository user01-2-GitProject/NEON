import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { clonePlanRefusal } from "@/lib/limits";
import { currentCaller } from "@/lib/current-user";
import { sanitizeError } from "@/lib/errors";
import { callerCanManageShow } from "@/lib/show-access";
import {
  CONSENT_VERSION,
  DEFAULT_CLONE_SETTINGS,
  MAX_CLONES_PER_SHOW,
  SAMPLES_NEED_BUCKET,
  cleanName,
  coerceSettings,
  consentStatement,
  deleteSample,
  insertClone,
  listClones,
  publicClone,
  putSample,
  sampleKey,
  sampleProblem,
} from "@/lib/voice-clones";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const NOT_FOUND = { error: "We couldn't find that show." };

async function gate(req: Request, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller || !(await callerCanManageShow(sql, id, caller))) return null;
  return caller;
}

// The show's cloned voices, with the consent each was added under. Owner only.
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  if (!(await gate(req, id))) return NextResponse.json(NOT_FOUND, { status: 404 });
  const clones = await listClones(sql, id);
  return NextResponse.json(
    { voices: clones.map(publicClone), consent_version: CONSENT_VERSION, consent_template: consentStatement("<speaker>", "<show>") },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// Add a cloned voice: multipart form with
//   file     the recording (10-30 s of clear speech)
//   name     what to call the voice in pickers (usually the host's name)
//   speaker  the real person speaking in the recording
//   consent  "yes": the uploader confirms the speaker agreed (the exact
//            statement is stored with the voice, with who confirmed and when)
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const caller = await gate(req, id);
  if (!caller) return NextResponse.json(NOT_FOUND, { status: 404 });
  const refusal = await clonePlanRefusal(sql, id);
  if (refusal) return NextResponse.json({ error: refusal }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!form || !file || typeof file === "string") {
    return NextResponse.json({ error: "Pick a recording of the speaker to upload." }, { status: 400 });
  }
  const speaker = cleanName(form.get("speaker"));
  const name = cleanName(form.get("name")) || speaker;
  if (!speaker) return NextResponse.json({ error: "Say whose voice this is." }, { status: 400 });
  if (form.get("consent") !== "yes") {
    return NextResponse.json(
      { error: `Confirm that ${speaker} agreed to have their voice cloned. We can't clone anyone's voice without their agreement.` },
      { status: 400 },
    );
  }
  const problem = sampleProblem(file.size, file.type);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const shows = (await sql`select title from shows where id = ${id}`) as { title: string }[];
  if (!shows[0]) return NextResponse.json(NOT_FOUND, { status: 404 });
  const existing = await listClones(sql, id);
  if (existing.length >= MAX_CLONES_PER_SHOW) {
    return NextResponse.json({ error: `A show can have up to ${MAX_CLONES_PER_SHOW} cloned voices. Remove one first.` }, { status: 409 });
  }

  const cloneId = randomUUID();
  const key = sampleKey(id, cloneId);
  const type = file.type.toLowerCase().split(";")[0].trim();
  try {
    await putSample(key, new Uint8Array(await file.arrayBuffer()), type);
  } catch (err) {
    const msg = err instanceof Error && err.message === SAMPLES_NEED_BUCKET ? SAMPLES_NEED_BUCKET : sanitizeError(err, "voice sample upload");
    return NextResponse.json({ error: msg }, { status: 500 });
  }
  try {
    const clone = await insertClone(sql, {
      id: cloneId,
      show_id: id,
      name,
      sample_key: key,
      sample_type: type,
      sample_bytes: file.size,
      settings: form.get("settings") ? coerceSettings(safeJson(String(form.get("settings")))) : DEFAULT_CLONE_SETTINGS,
      consent_speaker: speaker,
      consent_statement: consentStatement(speaker, shows[0].title),
      consent_by_user_id: caller.userId,
      consent_at: new Date().toISOString(),
    });
    return NextResponse.json({ voice: publicClone(clone) }, { status: 201 });
  } catch (err) {
    await deleteSample(key).catch(() => {});
    const raw = err instanceof Error ? err.message : String(err);
    if (/no such table/i.test(raw)) {
      return NextResponse.json({ error: "Cloned voices aren't switched on yet (the database needs one small update)." }, { status: 503 });
    }
    return NextResponse.json({ error: sanitizeError(err, "voice clone save") }, { status: 500 });
  }
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
