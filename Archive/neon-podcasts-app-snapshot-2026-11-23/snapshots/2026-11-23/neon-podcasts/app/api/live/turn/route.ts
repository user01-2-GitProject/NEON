import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { buildAgentPrompt, chooseAgent, type LiveAgent, type LiveTurn } from "@/lib/live";
import { generateLiveReply } from "@/lib/claude";
import { synthesize } from "@/lib/tts";

export const runtime = "nodejs";

type SessionRow = { id: string; topic: string; status: string };
type TurnRow = { speaker_type: "user" | "agent"; agent_id: string | null; text: string; sequence_no: number };

async function authorized(request: Request): Promise<boolean> {
  const cookie = request.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  return verifySessionToken(cookie);
}

function normalizeTurns(rows: TurnRow[]): LiveTurn[] {
  return rows.map((row) => ({ speakerType: row.speaker_type, agentId: row.agent_id, text: row.text }));
}

export async function POST(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!sessionId) return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  if (!text) return NextResponse.json({ error: "text is required" }, { status: 400 });
  if (text.length > 1000) return NextResponse.json({ error: "text is too long" }, { status: 400 });

  const sessions = (await sql`select id, topic, status from live_sessions where id = ${sessionId}`) as SessionRow[];
  const session = sessions[0];
  if (!session) return NextResponse.json({ error: "session not found" }, { status: 404 });
  if (session.status !== "active") return NextResponse.json({ error: "session is not active" }, { status: 409 });

  const existingRows = (await sql`
    select speaker_type, agent_id, text, sequence_no from live_turns where session_id = ${sessionId} order by sequence_no asc
  `) as TurnRow[];
  const agents = (await sql`
    select id, name, seat, role, system_prompt, voice_id, sort_order
    from live_agents where is_active = true order by sort_order asc
  `) as LiveAgent[];
  if (!agents.length) return NextResponse.json({ error: "no active agents configured" }, { status: 502 });

  const turns = normalizeTurns(existingRows);
  const nextSequence = existingRows.reduce((max, row) => Math.max(max, row.sequence_no), 0) + 1;
  const agent = chooseAgent(agents, turns);
  try {
    const reply = (await generateLiveReply(buildAgentPrompt(session.topic, [...turns, { speakerType: "user", agentId: null, text }], agent))).trim();
    if (!reply) throw new Error("empty provider reply");
    const audio = await synthesize(reply, agent.voice_id);
    await sql`
      insert into live_turns (session_id, speaker_type, agent_id, text, sequence_no)
      values (${sessionId}, 'user', null, ${text}, ${nextSequence})
    `;
    await sql`
      insert into live_turns (session_id, speaker_type, agent_id, text, sequence_no)
      values (${sessionId}, 'agent', ${agent.id}, ${reply}, ${nextSequence + 1})
    `;
    const responseTurns = [...turns, { speakerType: "user" as const, agentId: null, text }, { speakerType: "agent" as const, agentId: agent.id, text: reply }];
    return NextResponse.json({
      session: { id: session.id, topic: session.topic },
      turns: responseTurns,
      responses: [{ agentId: agent.id, agentName: agent.name, seat: agent.seat, text: reply, audioBase64: audio.audio.toString("base64"), contentType: audio.contentType }],
    });
  } catch {
    return NextResponse.json({ error: "live provider request failed" }, { status: 502 });
  }
}
