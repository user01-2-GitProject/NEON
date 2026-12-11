"use client";

import { useCallback, useEffect, useState } from "react";

// Owner-only: AI guests in a live session. Each one is a participant that
// listens to the room's turns and answers through OpenAI or AssemblyAI's LLM
// Gateway; its line is spoken by the normal voice pipeline.

type Agent = {
  id: string;
  participant_id: string;
  display_name: string;
  provider: "openai" | "assemblyai";
  model: string;
  voice: string | null;
  persona: string;
  enabled: boolean;
  last_reply_at: string | null;
};

type AgentsView = {
  agents: Agent[];
  providers: ("openai" | "assemblyai")[];
  default_models: Record<"openai" | "assemblyai", string>;
};

export default function LiveAgentsPanel({ sessionId }: { sessionId: string }) {
  const [view, setView] = useState<AgentsView | null>(null);
  const [name, setName] = useState("");
  const [provider, setProvider] = useState<"openai" | "assemblyai">("openai");
  const [model, setModel] = useState("");
  const [voice, setVoice] = useState("");
  const [persona, setPersona] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const base = `/api/live/${sessionId}/agents`;

  const load = useCallback(async () => {
    const res = await fetch(base, { cache: "no-store" });
    const data = (await res.json().catch(() => ({}))) as AgentsView & { error?: string };
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    setView(data);
    setModel((current) => current || data.default_models[provider]);
  }, [base, provider]);

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [load]);

  async function send(init: RequestInit & { url?: string }): Promise<Response> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(init.url ?? base, init);
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      await load();
      return res;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      await send({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: name.trim(),
          provider,
          model: model.trim(),
          voice: voice.trim() || undefined,
          persona: persona.trim() || undefined,
        }),
      });
      setName("");
      setVoice("");
      setPersona("");
      setNotice("Agent added. It answers the next lines in the room.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function toggle(agent: Agent) {
    try {
      await send({
        url: `${base}/${agent.id}`,
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !agent.enabled }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function remove(agent: Agent) {
    try {
      await send({ url: `${base}/${agent.id}`, method: "DELETE" });
      setNotice(`${agent.display_name} left the room.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <section className="panel" aria-label="Live agents">
      <h2>AI agents</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Add an AI guest powered by OpenAI or AssemblyAI. It reads the room and answers out loud
        through the voice pipeline. Needs that provider&rsquo;s key in Settings → Voice.
      </p>
      <form onSubmit={add}>
        <label htmlFor="agent-name">Name</label>
        <input id="agent-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Cohost bot" />
        <div className="row" style={{ alignItems: "flex-end", gap: 10, flexWrap: "wrap" }}>
          <label style={{ minWidth: 140 }}>
            Provider
            <select
              value={provider}
              onChange={(e) => {
                const next = e.target.value as "openai" | "assemblyai";
                setProvider(next);
                setModel(view?.default_models[next] ?? "");
              }}
            >
              {(view?.providers ?? ["openai", "assemblyai"]).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label style={{ minWidth: 220, flex: 1 }}>
            Model
            <input value={model} maxLength={120} onChange={(e) => setModel(e.target.value)} placeholder={view?.default_models[provider] ?? "model name"} />
          </label>
          <label style={{ minWidth: 220, flex: 1 }}>
            Voice (optional)
            <input value={voice} maxLength={100} onChange={(e) => setVoice(e.target.value)} placeholder="assemblyai:aai-kyla" />
          </label>
        </div>
        <label htmlFor="agent-persona" style={{ marginTop: 12 }}>
          Persona (optional)
        </label>
        <textarea
          id="agent-persona"
          value={persona}
          maxLength={2000}
          rows={2}
          onChange={(e) => setPersona(e.target.value)}
          placeholder="Dry, curious, asks good follow-up questions, never talks over people."
        />
        <div style={{ marginTop: 10 }}>
          <button type="submit" disabled={busy || !name.trim() || !model.trim()}>
            {busy ? "Working…" : "Add agent"}
          </button>
        </div>
      </form>
      {error ? <p className="error">{error}</p> : null}
      {notice ? <p className="muted" role="status">{notice}</p> : null}
      {view && view.agents.length > 0 ? (
        <div style={{ marginTop: 12 }}>
          {view.agents.map((agent) => (
            <div className="list-item" key={agent.id}>
              <div>
                <strong>{agent.display_name}</strong>
                <div className="muted" style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className="tag">{agent.provider}</span>
                  <span className="tag">{agent.model}</span>
                  {agent.voice ? <span className="tag">{agent.voice}</span> : null}
                  {agent.enabled ? <span className="tag active">answering</span> : <span className="tag">paused</span>}
                  {agent.last_reply_at ? <span className="tag">last: {new Date(agent.last_reply_at).toLocaleTimeString()}</span> : null}
                </div>
                {agent.persona ? <p className="muted" style={{ margin: "6px 0 0", fontSize: 13 }}>{agent.persona}</p> : null}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <button type="button" className="secondary" disabled={busy} onClick={() => void toggle(agent)}>
                  {agent.enabled ? "Pause" : "Resume"}
                </button>
                <button type="button" className="secondary" disabled={busy} onClick={() => void remove(agent)}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
