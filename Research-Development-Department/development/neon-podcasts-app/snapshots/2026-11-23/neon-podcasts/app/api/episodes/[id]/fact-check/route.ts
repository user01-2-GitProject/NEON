import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getAgentShowIds } from "@/lib/agent-auth";
import { COUNCIL_MEMBERS, FACT_CHECK_KINDS, mergeAgentNotes } from "@/lib/fact-check";
import type { FactCheck, FactCheckNote } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const showIds = await getAgentShowIds(req);
    if (!showIds) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

    const { id } = await params;
    let body: { notes?: unknown; model?: unknown; added_sources?: unknown };
    try { body = await req.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
    if (!Array.isArray(body.notes) || body.notes.length > 8 || typeof body.model !== "string" ||
        !COUNCIL_MEMBERS.includes(body.model as typeof COUNCIL_MEMBERS[number]) ||
        (body.added_sources !== undefined && (!Array.isArray(body.added_sources) || body.added_sources.length > 16 || body.added_sources.some((source) => typeof source !== "string" || source.length > 2000)))) {
      return NextResponse.json({ error: "Provide a model and up to 8 notes" }, { status: 400 });
    }

    const notes: FactCheckNote[] = [];
    for (const value of body.notes) {
      if (!value || typeof value !== "object") return NextResponse.json({ error: "Invalid note" }, { status: 400 });
      const note = value as Record<string, unknown>;
      if (!FACT_CHECK_KINDS.includes(note.kind as typeof FACT_CHECK_KINDS[number]) ||
          typeof note.message !== "string" || !note.message.trim() || note.message.length > 1000 ||
          (note.excerpt !== undefined && (typeof note.excerpt !== "string" || note.excerpt.length > 500)) ||
          (note.severity !== undefined && note.severity !== "minor" && note.severity !== "major")) {
        return NextResponse.json({ error: "Invalid note kind, message, or excerpt" }, { status: 400 });
      }
      notes.push({
        kind: note.kind as FactCheckNote["kind"],
        model: body.model,
        message: note.message.trim(),
        ...(typeof note.excerpt === "string" ? { excerpt: note.excerpt } : {}),
        ...(note.severity === "minor" || note.severity === "major" ? { severity: note.severity } : {}),
        ...(Array.isArray(note.added_sources) ? { added_sources: note.added_sources.filter((source): source is string => typeof source === "string").slice(0, 8) } : {}),
      });
    }

    const rows = await sql`
      select r.id as run_id, r.fact_check, s.title as show_title
      from episodes e join runs r on r.episode_id = e.id join shows s on s.id = e.show_id
      where e.id = ${id} and e.show_id = any(${showIds}::uuid[])
      order by r.started_at desc limit 1
    ` as { run_id: string; fact_check: FactCheck | null; show_title: string }[];
    if (!rows.length) return NextResponse.json({ error: "Episode not found" }, { status: 404 });

    const existing = rows[0].fact_check ?? {
      automatic: null,
      agent_notes: [],
      verdict: null,
      grade: null,
    } satisfies FactCheck;
    const merged = mergeAgentNotes(existing, notes, body.model, { topic: rows[0].show_title, format: "podcast" }, body.added_sources as string[] | undefined);
    await sql`update runs set fact_check = ${JSON.stringify(merged)}::jsonb where id = ${rows[0].run_id}`;
    return NextResponse.json({ ok: true, merged });
  } catch {
    return NextResponse.json({ error: "Unable to save fact-check notes" }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    let body: { score?: unknown; notes?: unknown };
    try { body = await req.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
    if (!(["A", "B", "C", "D", "F"] as const).includes(body.score as "A" | "B" | "C" | "D" | "F") ||
        typeof body.notes !== "string" || body.notes.length > 2000) {
      return NextResponse.json({ error: "Provide a valid grade and notes up to 2000 characters" }, { status: 400 });
    }
    const rows = await sql`
      select r.id as run_id, r.fact_check from episodes e
      join runs r on r.episode_id = e.id where e.id = ${id}
      order by r.started_at desc limit 1
    ` as { run_id: string; fact_check: FactCheck | null }[];
    if (!rows.length) return NextResponse.json({ error: "Episode not found" }, { status: 404 });
    const factCheck = rows[0].fact_check ?? { automatic: null, agent_notes: [], verdict: null, grade: null };
    const grade = {
      score: body.score as "A" | "B" | "C" | "D" | "F",
      tags: factCheck.grade?.tags ?? [],
      error_types: factCheck.grade?.error_types ?? [],
      caught_by: factCheck.grade?.caught_by ?? { quickdraw: 0, scholar: 0, free_models: 0 },
      notes: body.notes,
      overridden: true,
    };
    const merged = { ...factCheck, grade };
    await sql`update runs set fact_check = ${JSON.stringify(merged)}::jsonb where id = ${rows[0].run_id}`;
    return NextResponse.json({ ok: true, grade });
  } catch {
    return NextResponse.json({ error: "Unable to update grade" }, { status: 500 });
  }
}
