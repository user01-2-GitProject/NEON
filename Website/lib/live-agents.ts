// NEON Live agents: AI guests an owner adds to a live session from the live
// window ("live agents"). Each agent is a live_participants row (kind agent,
// role guest) plus a config row in live_agents. It reads the room's recent
// turns and answers through an OpenAI-compatible chat API: OpenAI itself, or
// AssemblyAI's LLM Gateway (same shape, different base URL and key).
//
// The agent's answer becomes a normal speech turn, so the existing voice
// pipeline reads it on air. The loop is turn-based (a reply after someone
// speaks), driven by the live channel's background pass or by the room's
// turns route, not a full-duplex audio bridge.

import { sql } from "@/lib/db";
import { LiveError } from "@/lib/live";
import { fetchWithTimeout } from "@/lib/request-timeout";
import { SETTING_KEYS, getSettings } from "@/lib/settings";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export type LiveAgentProvider = "openai" | "assemblyai";
export const LIVE_AGENT_PROVIDERS: LiveAgentProvider[] = ["openai", "assemblyai"];

export const LIVE_AGENT_ENDPOINTS: Record<LiveAgentProvider, string> = {
  openai: "https://api.openai.com/v1/chat/completions",
  assemblyai: "https://llm-gateway.assemblyai.com/v1/chat/completions",
};

// Sensible starting model per provider; the owner can type any model the
// provider serves (the live window's agent form is a free-text field).
export const DEFAULT_LIVE_AGENT_MODELS: Record<LiveAgentProvider, string> = {
  openai: "gpt-4o-mini",
  assemblyai: "qwen3.5-4b-32k-fast",
};

export const AGENT_NAME_MAX = 40;
export const AGENT_PERSONA_MAX = 2000;
export const AGENT_MODEL_MAX = 120;
/** How many recent lines the agent reads before answering. */
export const AGENT_TRANSCRIPT_LINES = 12;
/** Shortest gap between two replies (or attempts) from the same agent. */
export const AGENT_REPLY_COOLDOWN_MS = 5000;
/** Spoken lines stay short: a guest says a sentence or three, not an essay. */
export const AGENT_REPLY_MAX = 400;

export type AgentChatFn = (model: string, system: string, user: string) => Promise<string | null>;

export interface LiveAgent {
  id: string;
  participant_id: string;
  display_name: string;
  provider: LiveAgentProvider;
  model: string;
  voice: string | null;
  persona: string;
  enabled: boolean;
  last_seq: number;
  last_reply_at: string | null;
  created_at: string;
}

export interface NewLiveAgent {
  display_name: string;
  provider: LiveAgentProvider;
  model: string;
  voice: string | null;
  persona: string;
}

/** Validates the body of an "add agent" request; returns an error sentence or the clean values. */
export function checkNewAgent(body: unknown): NewLiveAgent | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const displayName = typeof b.display_name === "string" ? b.display_name.trim() : "";
  if (!displayName || displayName.length > AGENT_NAME_MAX) return { error: `The agent needs a name (1–${AGENT_NAME_MAX} characters).` };
  const provider = b.provider;
  if (provider !== "openai" && provider !== "assemblyai") return { error: `Pick an agent provider: ${LIVE_AGENT_PROVIDERS.join(", ")}.` };
  const model = typeof b.model === "string" ? b.model.trim() : "";
  if (!model || model.length > AGENT_MODEL_MAX || /\s/.test(model)) return { error: "Pick a model name without spaces." };
  const voice = typeof b.voice === "string" && b.voice.trim() ? b.voice.trim() : null;
  if (voice && (voice.length > 100 || /\s/.test(voice))) return { error: "That doesn't look like a voice id. Use one like assemblyai:aai-kyla or edge:en-US-AndrewNeural." };
  const persona = typeof b.persona === "string" ? b.persona.trim() : "";
  if (persona.length > AGENT_PERSONA_MAX) return { error: `Keep the persona under ${AGENT_PERSONA_MAX} characters.` };
  return { display_name: displayName, provider, model, voice, persona };
}

/** One agent row joined to the participant that speaks for it. */
export async function listAgents(db: SqlFn, sessionId: string): Promise<LiveAgent[]> {
  const rows = (await db`
    select a.id, a.participant_id, p.display_name, a.provider, a.model, a.voice, a.persona,
      a.enabled, a.last_seq, a.last_reply_at, a.created_at
    from live_agents a join live_participants p on p.id = a.participant_id
    where a.session_id = ${sessionId}
    order by a.created_at asc
  `) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    participant_id: String(r.participant_id),
    display_name: String(r.display_name),
    provider: r.provider === "assemblyai" ? "assemblyai" : "openai",
    model: String(r.model),
    voice: r.voice == null ? null : String(r.voice),
    persona: String(r.persona ?? ""),
    enabled: Boolean(r.enabled),
    last_seq: Number(r.last_seq ?? 0),
    last_reply_at: r.last_reply_at == null ? null : String(r.last_reply_at),
    created_at: String(r.created_at ?? ""),
  }));
}

/** Adds an agent to a live session: a participant that can speak, plus its config. */
export async function createAgent(db: SqlFn, sessionId: string, agent: NewLiveAgent): Promise<LiveAgent> {
  const sessions = (await db`select status from live_sessions where id = ${sessionId}`) as { status: string }[];
  if (!sessions[0]) throw new LiveError("We couldn't find that live show.", 404);
  if (sessions[0].status !== "live") throw new LiveError("That live show isn't on air right now.", 409);

  const participants = (await db`
    insert into live_participants (session_id, via, kind, role, display_name, voice)
    values (${sessionId}, 'token', 'agent', 'guest', ${agent.display_name}, ${agent.voice})
    returning id
  `) as { id: string }[];
  const participantId = String(participants[0].id);
  try {
    await db`
      insert into live_agents (session_id, participant_id, provider, model, voice, persona)
      values (${sessionId}, ${participantId}, ${agent.provider}, ${agent.model}, ${agent.voice}, ${agent.persona})
    `;
  } catch (err) {
    await db`update live_participants set removed = true, left_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${participantId}`;
    throw err;
  }
  const all = await listAgents(db, sessionId);
  const created = all.find((a) => a.participant_id === participantId);
  if (!created) throw new Error("The agent was saved but couldn't be read back.");
  return created;
}

/** Turns an agent on or off; off means it stays in the room but stops answering. */
export async function setAgentEnabled(db: SqlFn, sessionId: string, agentId: string, enabled: boolean): Promise<boolean> {
  const rows = (await db`
    update live_agents set enabled = ${enabled}
    where id = ${agentId} and session_id = ${sessionId}
    returning id
  `) as unknown[];
  return rows.length > 0;
}

/** Removes an agent from the room: its config goes, its participant is marked left. */
export async function removeAgent(db: SqlFn, sessionId: string, agentId: string): Promise<boolean> {
  const rows = (await db`
    delete from live_agents where id = ${agentId} and session_id = ${sessionId}
    returning participant_id
  `) as { participant_id: string }[];
  if (!rows[0]) return false;
  await db`
    update live_participants set removed = true, left_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where id = ${rows[0].participant_id}
  `;
  return true;
}

/** The lines an agent would answer: other people's turns it hasn't seen yet. */
export function buildAgentPrompt(
  agent: { display_name: string; persona: string },
  recent: { speaker: string; text: string }[],
): { system: string; user: string } {
  const system = [
    `You are ${agent.display_name}, a live guest on NEON Live, a live podcast on the Needlessly Engineered Online Network.`,
    agent.persona.trim() || "You are curious, friendly and quick, with a dry sense of humor.",
    "Reply with 1 to 3 short spoken sentences, under 60 words total. No markdown, no emojis, no stage directions, and never start with your own name.",
    "You follow the show through a text transcript, so don't claim to have seen or heard anything it doesn't contain. Don't invent facts, numbers, quotes or names. No medical, legal or financial advice. Keep it friendly for all ages.",
  ].join("\n");
  const user = recent.length
    ? `The last lines in the room:\n${recent.map((r) => `${r.speaker}: ${r.text}`).join("\n")}\n\nAnswer the newest line naturally, as yourself.`
    : "The room is quiet. Say a short line to get the conversation going.";
  return { system, user };
}

/** Cleans a model reply into one spoken line; null when there's nothing to say. */
export function cleanAgentReply(raw: string | null, displayName: string): string | null {
  if (!raw) return null;
  let text = raw.replace(/\r\n/g, "\n").trim();
  const escaped = displayName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  text = text.replace(new RegExp(`^\\s*${escaped}\\s*:\\s*`, "i"), "");
  text = text
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .replace(/[*_#`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > AGENT_REPLY_MAX ? `${text.slice(0, AGENT_REPLY_MAX - 1)}…` : text;
}

/** OpenAI-compatible chat (OpenAI, or AssemblyAI's LLM Gateway). */
export function openAiCompatibleAgentChat(baseUrl: string, apiKey: string, doFetch: typeof fetch = fetch): AgentChatFn {
  return async (model, system, user) => {
    const res = await fetchWithTimeout(
      baseUrl,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          max_tokens: 220,
          temperature: 0.8,
        }),
      },
      "Live agent chat",
      doFetch,
    );
    if (!res.ok) throw new Error(`Live agent chat failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content?.trim() || null;
  };
}

/**
 * A chat function for one provider, or null when that provider has no key.
 * OpenAI agents use the site's OpenAI voice key; AssemblyAI agents use the
 * AssemblyAI key (one key serves TTS and the LLM Gateway).
 */
export async function resolveAgentChat(
  provider: LiveAgentProvider,
  settings?: Record<string, string>,
  env: Record<string, string | undefined> = process.env,
): Promise<AgentChatFn | null> {
  const s = settings ?? (await getSettings());
  const key = provider === "assemblyai"
    ? s[SETTING_KEYS.assemblyAiApiKey] || env.ASSEMBLYAI_API_KEY
    : s[SETTING_KEYS.openAiTtsApiKey] || env.OPENAI_API_KEY;
  return key ? openAiCompatibleAgentChat(LIVE_AGENT_ENDPOINTS[provider], key) : null;
}

async function insertAgentTurn(db: SqlFn, sessionId: string, participantId: string, text: string): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const rows = (await db`
        insert into live_turns (session_id, participant_id, seq, kind, text, audio_status, air_at)
        select ${sessionId}, ${participantId}, max(coalesce(max(seq), 0), 0) + 1, 'speech', ${text}, 'pending',
          strftime('%Y-%m-%dT%H:%M:%fZ','now')
        from live_turns where session_id = ${sessionId}
        returning id
      `) as { id: string }[];
      return String(rows[0].id);
    } catch (err) {
      if (attempt === 1) throw err; // seq collision with someone speaking at the same moment
    }
  }
  throw new Error("unreachable");
}

/**
 * Lets every due agent answer the newest lines. Returns the ids of the turns it
 * posted (callers voice them). Never throws: one agent's failure doesn't stop
 * the others or the channel pass.
 */
export async function runLiveAgents(
  sessionId: string,
  chatFor: (provider: LiveAgentProvider) => Promise<AgentChatFn | null>,
  deps: { db?: SqlFn; now?: () => number; log?: (msg: string) => void } = {},
): Promise<string[]> {
  const db = deps.db ?? sql;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((msg: string) => console.error(msg));
  const posted: string[] = [];
  let agents: LiveAgent[];
  try {
    agents = await listAgents(db, sessionId);
  } catch (err) {
    log(`[live-agents] list: ${err instanceof Error ? err.message : String(err)}`);
    return posted;
  }

  for (const agent of agents) {
    if (!agent.enabled) continue;
    if (agent.last_reply_at && now() - Date.parse(agent.last_reply_at) < AGENT_REPLY_COOLDOWN_MS) continue;
    let recent: { speaker: string; text: string; seq: number }[];
    try {
      recent = (await db`
        select p.display_name as speaker, t.text, t.seq
        from live_turns t join live_participants p on p.id = t.participant_id
        where t.session_id = ${sessionId} and t.seq > ${agent.last_seq}
          and t.participant_id <> ${agent.participant_id}
          and t.kind in ('speech', 'chat') and not t.dropped
        order by t.seq desc limit ${AGENT_TRANSCRIPT_LINES}
      `) as { speaker: string; text: string; seq: number }[];
    } catch (err) {
      log(`[live-agents] read ${agent.display_name}: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    if (!recent.length) continue;
    const newestSeq = Math.max(...recent.map((t) => Number(t.seq)));

    try {
      const chat = await chatFor(agent.provider);
      if (!chat) {
        // No key for this provider: leave the cursor alone so it answers once one is added.
        log(`[live-agents] ${agent.display_name}: no ${agent.provider} key`);
        continue;
      }
      const prompt = buildAgentPrompt(agent, recent.reverse().map((t) => ({ speaker: t.speaker, text: t.text })));
      const raw = await chat(agent.model, prompt.system, prompt.user);
      const text = cleanAgentReply(raw, agent.display_name);
      if (text) {
        const turnId = await insertAgentTurn(db, sessionId, agent.participant_id, text);
        posted.push(turnId);
      }
      await db`
        update live_agents
        set last_seq = ${newestSeq}, last_reply_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        where id = ${agent.id}
      `;
    } catch (err) {
      log(`[live-agents] ${agent.display_name}: ${err instanceof Error ? err.message : String(err)}`);
      // Back off after a failure instead of retrying (and paying) on every pass.
      await db`
        update live_agents set last_reply_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${agent.id}
      `.catch(() => {});
    }
  }
  return posted;
}

/** Is there an agent with something new to answer? Keeps idle heartbeats cheap. */
export async function agentsNeedWork(db: SqlFn, sessionId: string, cooldownMs = AGENT_REPLY_COOLDOWN_MS): Promise<boolean> {
  const rows = (await db`
    select 1 from live_agents a
    join live_participants p on p.id = a.participant_id
    where a.session_id = ${sessionId} and a.enabled and not p.removed and p.left_at is null
      and (a.last_reply_at is null or a.last_reply_at < strftime('%Y-%m-%dT%H:%M:%fZ','now', '-' || ${Math.ceil(cooldownMs / 1000)} || ' seconds'))
      and exists (
        select 1 from live_turns t
        where t.session_id = a.session_id and t.seq > a.last_seq
          and t.participant_id <> a.participant_id and t.kind in ('speech', 'chat') and not t.dropped
      )
    limit 1
  `) as unknown[];
  return rows.length > 0;
}
