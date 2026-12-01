import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

export const runtime = "nodejs";

type SessionRow = { id: string; topic: string; status: string };
type TurnRow = { speaker_type: "user" | "agent"; agent_id: string | null; text: string; sequence_no: number };

async function authorized(request: Request): Promise<boolean> {
  const cookie = request.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  return verifySessionToken(cookie);
}

export async function POST(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const topic = typeof body.topic === "string" ? body.topic.trim() : "";
  if (!topic || topic.length > 200) return NextResponse.json({ error: "topic is required" }, { status: 400 });
  const rows = (await sql`
    insert into live_sessions (topic, status) values (${topic}, 'active')
    returning id, topic, status
  `) as SessionRow[];
  const agents = await sql`
    select id, name, seat, role, avatar_url, sort_order
    from live_agents where is_active = true order by sort_order asc
  `;
  return NextResponse.json({ session: rows[0], agents, turns: [] }, { status: 201 });
}

export async function GET(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id) return NextResponse.json({ error: "session id is required" }, { status: 400 });
  const sessions = (await sql`select id, topic, status from live_sessions where id = ${id}`) as SessionRow[];
  if (!sessions[0]) return NextResponse.json({ error: "session not found" }, { status: 404 });
  const rows = (await sql`
    select speaker_type, agent_id, text, sequence_no
    from live_turns where session_id = ${id} order by sequence_no asc
  `) as TurnRow[];
  return NextResponse.json({ session: sessions[0], turns: rows.map((row) => ({ speakerType: row.speaker_type, agentId: row.agent_id, text: row.text })) });
}
