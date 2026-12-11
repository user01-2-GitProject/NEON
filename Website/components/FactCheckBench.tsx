"use client";

import { useState } from "react";

type Note = { kind: string; message: string; excerpt?: string; persona?: string };
type Result = {
  error?: string;
  detail?: string;
  air_date?: string;
  datekeeper?: Note[];
  verdict?: "pass" | "fail";
  grade?: { score: string; notes: string };
  upheld?: Note[];
  dismissed?: { flag: Note; reason: string; flagger_agrees: boolean }[];
  seconds?: number;
  trace?: {
    air_date?: string;
    datekeeper: Note[];
    members: { persona: string; model: string; raw: string; notes: Note[] }[];
    lead?: { model: string; raw: string };
    rebuttals: { persona: string; flag: string; reason: string; raw: string; agrees: boolean }[];
  };
};

const SAMPLE_SCRIPT = `HOST: Happy Monday, everybody, and welcome back! Today is December 4th, here in 2025.
HOST: The city council voted 7 to 2 last night to approve the new bike lanes.`;
const SAMPLE_SOURCES = `City council minutes: the bike lane measure passed 6 to 3 on Thursday night.`;

const box: React.CSSProperties = { width: "100%", boxSizing: "border-box", fontFamily: "inherit", fontSize: 14, padding: 10, borderRadius: 8 };
const pre: React.CSSProperties = { whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 12, maxHeight: 240, overflow: "auto", margin: "6px 0 0" };

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function NoteList({ notes }: { notes: Note[] }) {
  if (!notes.length) return <p className="muted" style={{ margin: "4px 0" }}>Nothing flagged.</p>;
  return (
    <ul style={{ margin: "4px 0", paddingLeft: 18 }}>
      {notes.map((n, i) => (
        <li key={i} style={{ marginBottom: 4 }}>
          {n.persona ? <span className="tag qa" style={{ marginRight: 6 }}>{n.persona}</span> : null}
          <strong>{n.kind}:</strong> {n.message}
          {n.excerpt ? <span className="muted"> · “{n.excerpt}”</span> : null}
        </li>
      ))}
    </ul>
  );
}

export default function FactCheckBench({ models }: { models: { quickdraw: string; scholar: string; lead: string } }) {
  const [episodeId, setEpisodeId] = useState("");
  const [title, setTitle] = useState("");
  const [script, setScript] = useState("");
  const [sources, setSources] = useState("");
  const [airDate, setAirDate] = useState(today());
  const [busy, setBusy] = useState<"" | "dates" | "crew" | "load">("");
  const [result, setResult] = useState<Result | null>(null);
  const [loadError, setLoadError] = useState("");

  async function load() {
    setBusy("load");
    setLoadError("");
    try {
      const res = await fetch(`/api/fact-check/bench?episode=${encodeURIComponent(episodeId.trim())}`);
      const data = await res.json();
      if (!res.ok) setLoadError(data.error || "Couldn't load that episode.");
      else {
        setTitle(data.title);
        setScript(data.script);
        setSources(data.sources);
        setAirDate(data.air_date);
        setResult(null);
      }
    } catch {
      setLoadError("Couldn't load that episode.");
    } finally {
      setBusy("");
    }
  }

  async function run(mode: "dates" | "crew") {
    setBusy(mode);
    setResult(null);
    try {
      const res = await fetch("/api/fact-check/bench", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, title, script, sources, air_date: airDate }),
      });
      setResult(await res.json());
    } catch {
      setResult({ error: "Couldn't reach the server." });
    } finally {
      setBusy("");
    }
  }

  const trace = result?.trace;
  const datekeeper = result?.datekeeper ?? trace?.datekeeper ?? [];

  return (
    <div style={{ display: "grid", gap: 16, maxWidth: 860, width: "100%" }}>
      <p className="muted" style={{ margin: 0 }}>
        Try the fact check crew on any script. Nothing is saved or published. The Datekeeper check is free and instant;
        the full crew calls {models.quickdraw}, {models.scholar} and {models.lead} (Lead), which costs a little credit.
      </p>

      <section style={{ display: "grid", gap: 8 }}>
        <label htmlFor="fc-episode"><strong>Load an episode</strong> <span className="muted">(optional, paste its id)</span></label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <input id="fc-episode" value={episodeId} onChange={(e) => setEpisodeId(e.target.value)} placeholder="episode id" style={{ ...box, flex: "1 1 220px", width: "auto" }} />
          <button type="button" className="btn secondary" onClick={load} disabled={!episodeId.trim() || !!busy}>
            {busy === "load" ? "Loading…" : "Load"}
          </button>
          <button type="button" className="btn secondary" onClick={() => { setScript(SAMPLE_SCRIPT); setSources(SAMPLE_SOURCES); setTitle("Sample with planted errors"); setResult(null); }}>
            Use a sample with errors
          </button>
        </div>
        {loadError ? <p role="alert" style={{ color: "var(--warn)", margin: 0 }}>{loadError}</p> : null}
      </section>

      <section style={{ display: "grid", gap: 8 }}>
        <label htmlFor="fc-date"><strong>Air date</strong></label>
        <input id="fc-date" type="date" value={airDate} onChange={(e) => setAirDate(e.target.value)} style={{ ...box, maxWidth: 220 }} />
        <label htmlFor="fc-script"><strong>Script</strong></label>
        <textarea id="fc-script" value={script} onChange={(e) => setScript(e.target.value)} rows={10} style={box} />
        <label htmlFor="fc-sources"><strong>Sources</strong> <span className="muted">(briefing and research the script was written from)</span></label>
        <textarea id="fc-sources" value={sources} onChange={(e) => setSources(e.target.value)} rows={6} style={box} />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" className="btn secondary" onClick={() => run("dates")} disabled={!script.trim() || !!busy}>
            {busy === "dates" ? "Checking…" : "Check dates only"}
          </button>
          <button type="button" className="btn" onClick={() => run("crew")} disabled={!script.trim() || !!busy} aria-busy={busy === "crew"}>
            {busy === "crew" ? "Crew is checking… (up to a minute)" : "Run full crew"}
          </button>
        </div>
      </section>

      {result ? (
        <section aria-live="polite" style={{ display: "grid", gap: 12, borderTop: "1px solid var(--border, #333)", paddingTop: 12 }}>
          {result.error ? <p role="alert" style={{ color: "var(--warn)", margin: 0 }}>{result.error} {result.detail}</p> : null}
          {result.verdict ? (
            <p style={{ margin: 0, fontSize: 18 }}>
              <strong>{result.verdict === "pass" ? "Pass" : "Fail"}</strong>
              {result.grade ? <> · Grade {result.grade.score} · {result.grade.notes}</> : null}
              {result.seconds ? <span className="muted"> · {result.seconds}s</span> : null}
            </p>
          ) : null}

          <div>
            <h2 style={{ fontSize: 16, margin: 0 }}>Datekeeper</h2>
            <p className="muted" style={{ margin: "2px 0" }}>Air date: {result.air_date ?? trace?.air_date}</p>
            <NoteList notes={datekeeper} />
          </div>

          {result.upheld ? (
            <div>
              <h2 style={{ fontSize: 16, margin: 0 }}>Flags that stand</h2>
              <NoteList notes={result.upheld} />
            </div>
          ) : null}

          {result.dismissed?.length ? (
            <div>
              <h2 style={{ fontSize: 16, margin: 0 }}>Flags the Lead threw out</h2>
              <ul style={{ margin: "4px 0", paddingLeft: 18 }}>
                {result.dismissed.map((d, i) => (
                  <li key={i}>
                    <span className="tag qa" style={{ marginRight: 6 }}>{d.flag.persona}</span>
                    {d.flag.message} · <strong>Lead:</strong> {d.reason} ·{" "}
                    {d.flagger_agrees ? "flagger agreed" : <strong>flagger still disagrees (fails)</strong>}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {trace?.members.length ? (
            <details>
              <summary>What each checker said</summary>
              {trace.members.map((m) => (
                <div key={m.persona} style={{ marginTop: 8 }}>
                  <strong>{m.persona}</strong> <span className="muted">({m.model})</span>
                  <NoteList notes={m.notes} />
                  <pre style={pre}>{m.raw}</pre>
                </div>
              ))}
              {trace.lead ? (
                <div style={{ marginTop: 8 }}>
                  <strong>Lead</strong> <span className="muted">({trace.lead.model})</span>
                  <pre style={pre}>{trace.lead.raw}</pre>
                </div>
              ) : null}
              {trace.rebuttals.map((r, i) => (
                <div key={i} style={{ marginTop: 8 }}>
                  <strong>{r.persona} rebuttal</strong> <span className="muted">({r.agrees ? "agrees" : "disagrees"})</span>
                  <pre style={pre}>{r.raw}</pre>
                </div>
              ))}
            </details>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
