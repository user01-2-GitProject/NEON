"use client";

import { useState } from "react";
import { readJson } from "./generation-client";

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** Every sentence of a transcript in its own box. One can be saved, or every
 * changed one at once; the page stays where it is. `gaps` is the text between
 * the sentences (one more than there are sentences), so the script can be put
 * back together without touching anything else. */
export default function TranscriptEditor({
  episodeId,
  title,
  audioUrl,
  sentences,
  gaps,
}: {
  episodeId: string;
  title: string;
  audioUrl: string | null;
  sentences: string[];
  gaps: string[];
}) {
  const [saved, setSaved] = useState(sentences);
  const [drafts, setDrafts] = useState(sentences);
  const [saving, setSaving] = useState<number | "all" | null>(null);
  const [status, setStatus] = useState<{ at: number | "all"; text: string; error?: boolean } | null>(null);
  const [version, setVersion] = useState(0);

  const isChanged = (i: number) => tidy(drafts[i]) !== tidy(saved[i]);
  const changed = drafts.flatMap((_, i) => (isChanged(i) ? [i] : []));
  const build = (texts: string[]) => gaps[0] + texts.map((text, i) => text + gaps[i + 1]).join("");

  async function save(at: number | "all") {
    const picked = at === "all" ? changed : [at];
    const empty = picked.find((i) => !tidy(drafts[i]));
    if (empty !== undefined) {
      setStatus({ at, text: `Sentence ${empty + 1} is empty. Write something in it first.`, error: true });
      return;
    }
    const next = saved.map((text, i) => (picked.includes(i) ? tidy(drafts[i]) : text));
    setSaving(at);
    setStatus(null);
    try {
      const res = await fetch(`/api/episodes/${episodeId}/splice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ was: build(saved), script: build(next) }),
      });
      const result = await readJson<{ waitingForReview?: boolean }>(res, "save-transcript");
      setSaved(next);
      setDrafts((now) => now.map((text, i) => (picked.includes(i) ? next[i] : text)));
      if (!result.waitingForReview) setVersion((v) => v + 1);
      setStatus({ at, text: result.waitingForReview ? "Saved. Original audio stays live until the corrected script earns a fresh A." : audioUrl ? "Saved. The new audio is ready; listen at the join." : "Saved." });
    } catch (err) {
      setStatus({ at, text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setSaving(null);
    }
  }

  const note = (at: number | "all") =>
    status?.at === at ? (
      <span className={status.error ? "error" : "muted"} role={status.error ? "alert" : "status"}>{status.text}</span>
    ) : null;
  const busyLabel = audioUrl ? "Saving and re-reading…" : "Saving…";

  return (
    <>
      {audioUrl ? (
        <audio
          key={version}
          controls
          preload="none"
          src={version ? `${audioUrl}${audioUrl.includes("?") ? "&" : "?"}v=${version}` : audioUrl}
          aria-label={`Play ${title}`}
        />
      ) : null}
      <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
        {drafts.map((text, i) => (
          <div key={i} className="panel" style={{ padding: 12, border: isChanged(i) ? "2px solid var(--accent)" : undefined }}>
            <label htmlFor={`sentence-${i}`}>
              <strong>Sentence {i + 1}</strong>
              {isChanged(i) ? " (not saved yet)" : ""}
            </label>
            <textarea
              id={`sentence-${i}`}
              rows={3}
              maxLength={4000}
              value={text}
              disabled={saving !== null}
              onChange={(event) => setDrafts((now) => now.map((old, j) => (j === i ? event.target.value : old)))}
              style={{ width: "100%", margin: "6px 0" }}
            />
            <div className="edit-actions" style={{ alignItems: "center" }}>
              <button type="button" className="btn secondary" disabled={saving !== null || !isChanged(i)} onClick={() => save(i)}>
                {saving === i ? busyLabel : "Save this sentence"}
              </button>
              {note(i)}
            </div>
          </div>
        ))}
      </div>
      <div className="transcript-save-all">
        <button type="button" className="btn" disabled={saving !== null || !changed.length} onClick={() => save("all")}>
          {saving === "all" ? busyLabel : changed.length ? `Save all (${changed.length} changed)` : "Save all"}
        </button>
        {note("all")}
      </div>
    </>
  );
}
