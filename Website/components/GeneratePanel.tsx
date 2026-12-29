"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { NarrationMode } from "@/lib/types";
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
  // A script the checks stop is made again by itself: which try this page is on.
  const [tryNumber, setTryNumber] = useState(1);

  useEffect(() => {
    if (!runId) return;
    let active = true;
    setBusy(true);
    (async () => {
      try {
        setProgress(tryNumber > 1 ? `Didn't pass the fact check. Making it again (try ${tryNumber})…` : "Writing script…");
        const run = await pollRun(runId);
        if (!active) return;
        if (run.status === "failed") throw new Error(run.error || "Generation didn't finish — try again");
        let held = false;
        let remakeRunId: string | undefined;
        if (runMode === "auto") {
          if (!run.episodeId) throw new Error("The episode didn't come through. Check the show page — if it's not there, try generating it again.");
          setProgress("Checking the script, then making audio…");
          ({ held, remakeRunId } = await makeEpisodeAudio(run.episodeId, runId));
        }
        if (!active) return;
        if (held && remakeRunId) {
          setTryNumber((n) => n + 1);
          setRunId(remakeRunId);
          router.refresh();
          return;
        }
        if (held) {
          setError(`This episode isn't out. ${tryNumber > 1 ? `NEON made it ${tryNumber} times and it` : "It"} didn't pass the fact check. The script and what stopped it are in the list of episodes.`);
          router.refresh();
          return;
        }
        setDone(runMode === "auto" ? "Episode generated with audio" : "Episode script generated");
        router.refresh();
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (active) { setBusy(false); setProgress(null); }
      }
    })();
    return () => { active = false; };
    // tryNumber only changes together with runId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, router, runMode]);

  async function generate() {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await fetch(`/api/shows/${showId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await readJson<{ runId: string }>(res, "start-generation");
      setTryNumber(1);
      setRunMode(mode);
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

      <div style={{ marginTop: 10 }}>
        <label htmlFor="mode">Who reads it?</label>
        <select
          id="mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as NarrationMode)}
        >
          <option value="auto">The app reads it aloud</option>
          <option value="external">Just the script, I'll record it myself</option>
        </select>
      </div>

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
            : mode === "external"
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
