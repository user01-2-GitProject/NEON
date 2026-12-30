"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { NarrationMode } from "@/lib/types";
import EpisodeAllowance, { useMembership, type EpisodeKind } from "@/components/EpisodeAllowance";
import { waitWords } from "@/lib/wait-words";
import { makeEpisodeAudio, pollRun, readJson } from "@/components/generation-client";

export default function GeneratePanel({
  showId,
  activeBriefings,
  narrationMode,
  canAddSource = true,
}: {
  showId: string;
  activeBriefings: number;
  narrationMode: NarrationMode;
  /** False for members, who have no source material panel to point at. */
  canAddSource?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<NarrationMode>(narrationMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(searchParams.get("runId"));
  const [runMode, setRunMode] = useState<NarrationMode>(narrationMode);
  const [kind, setKind] = useState<EpisodeKind>("standard");
  const mine = useMembership(`${runId} ${done} ${error}`);

  useEffect(() => {
    if (!runId) return;
    let active = true;
    setBusy(true);
    (async () => {
      try {
        setProgress("Writing script…");
        const run = await pollRun(runId, undefined, undefined, (r) => { if (active) setProgress(waitWords(r) ?? "Writing script…"); });
        if (!active) return;
        if (run.status === "failed") throw new Error(run.error || "Generation didn't finish — try again");
        let held = false;
        if (runMode === "auto") {
          if (!run.episodeId) throw new Error("The episode didn't come through. Check the show page — if it's not there, try generating it again.");
          setProgress("Checking the script, then making audio…");
          ({ held } = await makeEpisodeAudio(run.episodeId, runId));
        }
        if (!active) return;
        setDone(held ? "Script saved without audio: it hasn't passed its checks yet" : runMode === "auto" ? "Episode generated with audio" : "Episode script generated");
        router.refresh();
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (active) { setBusy(false); setProgress(null); }
      }
    })();
    return () => { active = false; };
  }, [runId, router, runMode]);

  async function generate() {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await fetch(`/api/shows/${showId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mine ? { kind } : { mode }),
      });
      const data = await readJson<{ runId: string }>(res, "start-generation");
      setRunMode(mine ? "auto" : mode);
      setRunId(data.runId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <h2>Make an episode</h2>
      <p className="muted">
        Writes a script from your show{canAddSource ? " and its source material" : ""}, then reads it aloud for you (or gives you the
        script to record yourself).
      </p>

      {mine ? <EpisodeAllowance mine={mine} kind={kind} onKind={setKind} disabled={busy} /> : <div style={{ marginTop: 10 }}>
        <label htmlFor="mode">Who reads it?</label>
        <select
          id="mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as NarrationMode)}
        >
          <option value="auto">The app reads it aloud</option>
          <option value="external">Just the script, I'll record it myself</option>
        </select>
      </div>}

      {!canAddSource ? null : activeBriefings === 0 ? (
        <p className="muted">
          No source material in use, so this episode will be general. Add notes, a link or a document above
          for real content.
        </p>
      ) : (
        <p className="muted">
          Using {activeBriefings} piece{activeBriefings === 1 ? "" : "s"} of source material.
        </p>
      )}
      <div style={{ marginTop: 12 }}>
        <button onClick={generate} disabled={busy}>
          {busy
            ? progress || "Making it… (~a few minutes)"
            : mode === "external" && !mine
              ? "Generate script"
              : "Generate now"}
        </button>
      </div>
      {busy && runId ? <p className="muted">You can leave this page. NEON will keep working on the episode.</p> : null}
      {done ? <p className="muted" style={{ marginTop: 10 }}>✅ {done}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
