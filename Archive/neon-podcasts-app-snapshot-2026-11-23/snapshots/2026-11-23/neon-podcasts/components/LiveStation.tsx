"use client";

import { FormEvent, useRef, useState } from "react";

type Agent = {
  id: string;
  name: string;
  seat: string;
  role: string;
  avatar_url?: string | null;
};

type Turn = {
  speakerType: "user" | "agent";
  agentId: string | null;
  text: string;
};

type Session = {
  id: string;
  topic: string;
  status: string;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function speechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const speechWindow = window as typeof window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition || null;
}

export default function LiveStation() {
  const [topic, setTopic] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [typedMode, setTypedMode] = useState(false);
  const [typedText, setTypedText] = useState("");
  const [status, setStatus] = useState<"idle" | "listening" | "thinking" | "speaking" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const recognition = useRef<SpeechRecognitionLike | null>(null);

  const startBroadcast = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      const response = await fetch("/api/live/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: topic.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not start broadcast");
      setSession(data.session);
      setAgents(data.agents || []);
      setTurns(data.turns || []);
      setStatus("idle");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start broadcast");
      setStatus("error");
    }
  };

  const playResponses = async (responses: Array<{ audioBase64?: string; contentType?: string }>) => {
    for (const response of responses) {
      if (!response.audioBase64) continue;
      const audio = new Audio(`data:${response.contentType || "audio/mpeg"};base64,${response.audioBase64}`);
      setStatus("speaking");
      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        void audio.play().catch(() => resolve());
      });
    }
    setStatus("idle");
  };

  const sendTurn = async (text: string) => {
    if (!session || !text.trim()) return;
    setError(null);
    setStatus("thinking");
    try {
      const response = await fetch("/api/live/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.id, text: text.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not send turn");
      setTurns(data.turns || []);
      setTypedText("");
      await playResponses(data.responses || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send turn");
      setStatus("error");
    }
  };

  const startSpeaking = () => {
    const Constructor = speechRecognitionConstructor();
    if (!Constructor) {
      setTypedMode(true);
      return;
    }
    const instance = new Constructor();
    instance.continuous = false;
    instance.interimResults = false;
    instance.lang = "en-US";
    instance.onresult = (event) => {
      const result = event.results[0]?.[0]?.transcript || "";
      void sendTurn(result);
    };
    instance.onerror = () => {
      setError("Speech recognition was unavailable. Type your turn instead.");
      setStatus("error");
      setTypedMode(true);
    };
    instance.onend = () => {
      if (status === "listening") setStatus("idle");
    };
    recognition.current = instance;
    setStatus("listening");
    instance.start();
  };

  const stopSpeaking = () => {
    recognition.current?.stop();
    recognition.current = null;
    setStatus("idle");
  };

  const latestTurn = turns[turns.length - 1];
  const latestAgentId = latestTurn?.speakerType === "agent" ? latestTurn.agentId : null;
  const listening = status === "listening";

  return (
    <section className="live-station" aria-label="Live agent station">
      <form className="panel" onSubmit={startBroadcast}>
        <label htmlFor="broadcast-topic">Broadcast topic</label>
        <input
          id="broadcast-topic"
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          placeholder="What should the agents discuss?"
          maxLength={200}
          required
        />
        <button type="submit">Start broadcast</button>
      </form>

      <div className="panel">
        <div className="live-header">
          <div>
            <h2>{session ? session.topic : "Live station"}</h2>
            <p className="muted">A turn-based conversation with your configured agents.</p>
          </div>
          <span className="tag active" aria-live="polite">{status}</span>
        </div>

        <div className="live-seats" aria-label="Agent seats">
          {agents.map((agent) => (
            <article className={`live-seat${agent.id === latestAgentId ? " is-speaking" : ""}`} key={agent.id}>
              {agent.avatar_url ? (
                <img
                  className="live-avatar"
                  src={agent.avatar_url}
                  alt={`${agent.name} profile picture`}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="live-avatar live-avatar-fallback" aria-hidden="true">
                  {agent.name.charAt(0).toUpperCase()}
                </span>
              )}
              <span className="tag">{agent.seat}</span>
              <strong>{agent.name}</strong>
              <span className="muted">{agent.role}</span>
            </article>
          ))}
        </div>

        <div className="live-controls">
          <button type="button" onClick={listening ? stopSpeaking : startSpeaking} disabled={!session || status === "thinking" || status === "speaking"}>
            {listening ? "Stop speaking" : "Start speaking"}
          </button>
          <button type="button" className="secondary" onClick={() => setTypedMode((value) => !value)} disabled={!session}>
            {typedMode ? "Hide typed input" : "Type instead"}
          </button>
        </div>

        {typedMode && session ? (
          <form className="live-typed" onSubmit={(event) => { event.preventDefault(); void sendTurn(typedText); }}>
            <label htmlFor="typed-turn">Typed turn</label>
            <textarea id="typed-turn" value={typedText} onChange={(event) => setTypedText(event.target.value)} placeholder="Write what you want to say..." maxLength={1000} />
            <button type="submit" disabled={!typedText.trim() || status === "thinking" || status === "speaking"}>Send turn</button>
          </form>
        ) : null}

        {error ? <p className="error" role="alert">{error}</p> : null}

        <div className="live-transcript" aria-label="Transcript">
          {turns.length === 0 ? <p className="muted">Your transcript will appear here.</p> : turns.map((turn, index) => (
            <p key={`${turn.agentId || "user"}-${index}`}>
              <strong>{turn.speakerType === "user" ? "You" : agents.find((agent) => agent.id === turn.agentId)?.name || "Agent"}:</strong>{" "}
              {turn.text}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}
