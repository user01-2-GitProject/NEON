"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { Episode, FactCheck, FactCheckNote, Run } from "@/lib/types";
import { buildFactCheckPrompt } from "@/lib/fact-check";

const FACT_CHECK_LABELS: Record<FactCheckNote["kind"], string> = {
  error: "Contradicts source",
  unsupported: "Not in sources",
  outdated: "Outdated",
  context: "Missing context",
};

function FactCheckNotes({ episodeId, factCheck }: { episodeId: string; factCheck: FactCheck | null }) {
  const router = useRouter();
  const [score, setScore] = useState(factCheck?.grade?.score ?? "A");
  const [gradeNotes, setGradeNotes] = useState(factCheck?.grade?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notes = [...(factCheck?.automatic?.notes ?? []), ...(factCheck?.agent_notes ?? [])];
  if (notes.length === 0 && !factCheck?.grade && !factCheck?.verdict) return null;

  async function saveGrade(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/episodes/${episodeId}/fact-check`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ score, notes: gradeNotes }) });
      if (!response.ok) throw new Error("Could not save grade");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally { setSaving(false); }
  }
  return (
    <details style={{ marginTop: 10, borderLeft: "3px solid #c78b24", paddingLeft: 10 }}>
      <summary style={{ color: "#8a5a00", cursor: "pointer" }}>
        Fact-check notes ({notes.length})
        {factCheck?.verdict ? ` · ${factCheck.verdict}` : ""}
        {factCheck?.grade ? ` · grade ${factCheck.grade.score}` : ""}
      </summary>
      <ul style={{ margin: "8px 0", paddingLeft: 20 }}>
        {notes.map((note, index) => (
          <li key={`${note.kind}:${note.message}:${index}`} style={{ marginBottom: 8 }}>
            <strong>{FACT_CHECK_LABELS[note.kind] ?? note.kind}:</strong> {note.message}
            {note.excerpt ? <div className="muted">“{note.excerpt}”</div> : null}
            {note.agreed ? <div className="muted">{note.agreed} model{note.agreed === 1 ? "" : "s"} agreed</div> : null}
          </li>
        ))}
      </ul>
      {factCheck?.grade ? (
        <div style={{ marginBottom: 8 }}>
          <div className="muted">Tags: {factCheck.grade.tags.join(", ") || "—"}</div>
          <div className="muted">Caught by: Quickdraw {factCheck.grade.caught_by.quickdraw}, Scholar {factCheck.grade.caught_by.scholar}, free models {factCheck.grade.caught_by.free_models}</div>
          <form onSubmit={saveGrade} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
            <label>Override grade <select value={score} onChange={(event) => setScore(event.target.value as typeof score)}>
              {["A", "B", "C", "D", "F"].map((grade) => <option key={grade}>{grade}</option>)}
            </select></label>
            <input aria-label="Grade notes" value={gradeNotes} maxLength={2000} onChange={(event) => setGradeNotes(event.target.value)} placeholder="Owner notes" />
            <button className="btn secondary" disabled={saving}>{saving ? "Saving…" : "Save grade"}</button>
            {error ? <span className="error">{error}</span> : null}
          </form>
        </div>
      ) : null}
    </details>
  );
}

function FactCheckPromptButtons({ episodeId, script, briefingSnapshot }: { episodeId: string; script: string; briefingSnapshot: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function copy(persona: "quickdraw" | "scholar", label: string) {
    const { system, user } = buildFactCheckPrompt(script, briefingSnapshot, persona);
    try {
      await navigator.clipboard.writeText(`${system}\n\n${user}\n\nEpisode ID: ${episodeId}`);
      setCopied(label);
      setError(null);
    } catch {
      setCopied(null);
      setError("Clipboard access failed");
    }
  }
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <button className="btn secondary" onClick={() => void copy("quickdraw", "Codex")}>Fact-check with Codex</button>
      <button className="btn secondary" onClick={() => void copy("scholar", "Muse")}>Fact-check with Muse</button>
      {copied ? <span className="muted">{copied} prompt copied</span> : null}
      {error ? <span className="error">{error}</span> : null}
    </span>
  );
}

function fmtDuration(seconds: number | null): string {
  if (!seconds) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtSize(bytes: number | null): string {
  if (!bytes) return "—";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function UploadAudio({ episodeId }: { episodeId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/episodes/${episodeId}/audio`, {
        method: "POST",
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Upload failed");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <span>
      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.wav"
        style={{ display: "none" }}
        onChange={onFile}
      />
      <button
        className="btn secondary"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? "Uploading…" : "Upload audio"}
      </button>
      {error ? <span className="error" style={{ marginLeft: 8 }}>{error}</span> : null}
    </span>
  );
}

export default function EpisodesPanel({
  initialEpisodes,
  runs,
}: {
  initialEpisodes: Episode[];
  runs: Run[];
}) {
  const runsByEpisode = new Map(runs.map((run) => [run.episode_id, run]));
  return (
    <div className="panel">
      <h2>Episodes</h2>

      {initialEpisodes.length === 0 ? (
        <p className="muted">No episodes yet. Generate one above.</p>
      ) : (
        initialEpisodes.map((ep) => (
          <div className="list-item" key={ep.id} style={{ flexDirection: "column", alignItems: "stretch" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <div>
                <strong>{ep.title}</strong>{" "}
                <span className={`tag ${ep.status === "failed" ? "failed" : ep.status === "published" ? "active" : ""}`}>
                  {ep.status}
                </span>
                <div className="muted">
                  {fmtDuration(ep.duration_seconds)} · {fmtSize(ep.byte_size)} ·{" "}
                  {new Date(ep.created_at).toLocaleString()}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
                <a className="btn secondary" href={`/api/episodes/${ep.id}/script`}>
                  Download script (.md)
                </a>
                {ep.audio_url ? (
                  <a className="btn" href={`${ep.audio_url}?download=1`}>
                    Download mp3
                  </a>
                ) : (
                  <UploadAudio episodeId={ep.id} />
                )}
              </div>
            </div>

            {!ep.audio_url ? (
              <p className="muted" style={{ marginTop: 8 }}>
                Script-only draft. Narrate it externally (e.g. in Muse), then upload the finished
                audio to publish this episode.
              </p>
            ) : null}

            <FactCheckPromptButtons episodeId={ep.id} script={ep.script} briefingSnapshot={runsByEpisode.get(ep.id)?.briefing_snapshot ?? ""} />

            {ep.audio_url ? <audio controls preload="none" src={ep.audio_url} /> : null}

            {ep.show_notes ? (
              <details style={{ marginTop: 10 }}>
                <summary className="muted">Show notes</summary>
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{ep.show_notes}</pre>
              </details>
            ) : null}

            <details style={{ marginTop: 6 }}>
              <summary className="muted">Transcript / script</summary>
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{ep.script}</pre>
            </details>
            <FactCheckNotes key={ep.id} episodeId={ep.id} factCheck={runsByEpisode.get(ep.id)?.fact_check ?? null} />
          </div>
        ))
      )}

      <h3 style={{ marginTop: 24 }}>Run history</h3>
      {runs.length === 0 ? (
        <p className="muted">No generation runs yet.</p>
      ) : (
        runs.map((run) => {
          const episode = initialEpisodes.find((item) => item.id === run.episode_id);
          const cost = run.cost_cents === null ? "—" : `$${(run.cost_cents / 100).toFixed(2)}`;
          return (
            <div className="list-item" key={run.id}>
              <div>
                <span
                  className={`tag ${
                    run.status === "done" ? "active" : run.status === "failed" ? "failed" : ""
                  }`}
                >
                  {run.status}
                </span>{" "}
                <span className="muted">
                  {fmtDuration(episode?.duration_seconds ?? null)} · {cost}
                  {run.attempt_count > 0 ? ` · attempt ${run.attempt_count}/5` : ""}
                </span>
                {run.error ? <div className="error">{run.error}</div> : null}
              </div>
              <span className="muted">{new Date(run.started_at).toLocaleString()}</span>
            </div>
          );
        })
      )}
    </div>
  );
}
