"use client";

// The top of a brand-new show's page, for the person who made it: what's
// happening with their first episode right now, then the episode itself.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { makeEpisodeAudio, pollRun, readJson } from "@/components/generation-client";
import ShareButton from "@/components/ShareButton";
import type { Episode, Run } from "@/lib/types";

type Stage = "idle" | "writing" | "recording" | "failed";
const STEPS: { stage: Stage; label: string }[] = [
  { stage: "writing", label: "Writing the script" },
  { stage: "recording", label: "Recording it" },
];

// A phone that locks drops its requests while NEON keeps working, so a lost
// connection is retried and only a real answer counts as a failure.
const patientFetch: typeof fetch = async (input, init) => {
  for (let tries = 0; ; tries++) {
    try {
      return await fetch(input, init);
    } catch (e) {
      if (tries >= 20) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
};

export default function FirstEpisode({ showId, title, rssToken, run, episode }: {
  showId: string;
  title: string;
  rssToken: string;
  /** The newest run, if any. */
  run: Pick<Run, "id" | "status" | "episode_id" | "error"> | null;
  /** The show's only episode, if it has one. */
  episode: Pick<Episode, "id" | "title" | "status" | "audio_url"> | null;
}) {
  const router = useRouter();
  const ready = Boolean(episode?.audio_url);
  const [stage, setStage] = useState<Stage>(!run ? "idle" : run.status === "failed" ? "failed" : run.episode_id ? "recording" : "writing");
  const [error, setError] = useState<string | null>(run?.status === "failed" ? run.error : null);
  const live = useRef(true);
  const watching = useRef<string | null>(null);
  // The run a retry should pick up, so a script that exists isn't written (and counted) twice.
  const latest = useRef(run ? { id: run.id, episodeId: run.episode_id } : null);

  const watch = useCallback(async (runId: string, episodeId?: string | null) => {
    if (watching.current === runId) return;
    watching.current = runId;
    let next: string | null = null;
    setError(null);
    try {
      let id = episodeId;
      if (!id) {
        setStage("writing");
        const result = await pollRun(runId, patientFetch);
        if (result.status === "failed" || !result.episodeId) throw new Error(result.error || "The script didn't come through.");
        id = result.episodeId;
        latest.current = { id: runId, episodeId: id };
      }
      if (!live.current) return;
      setStage("recording");
      const { held, remakeRunId } = await makeEpisodeAudio(id, runId, patientFetch);
      if (!live.current) return;
      if (held && remakeRunId) {
        // Stopped by the fact check, and NEON is making it again: follow that run.
        latest.current = { id: remakeRunId, episodeId: null };
        next = remakeRunId;
      } else if (held) {
        latest.current = null; // "Try again" starts a new episode.
        throw new Error("The script didn't pass the fact check, so this episode isn't out. Your show is saved.");
      } else {
        router.refresh();
      }
    } catch (e) {
      if (!live.current) return;
      setStage("failed");
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      watching.current = null;
    }
    if (next) await watch(next);
  }, [router]);

  useEffect(() => {
    live.current = true;
    if (!ready && run && run.status !== "failed") void watch(run.id, run.episode_id);
    return () => { live.current = false; };
    // Only what the page loaded with; later runs start from the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    // A script that's already written only needs its audio, which is free to retry.
    if (latest.current?.episodeId) return watch(latest.current.id, latest.current.episodeId);
    setStage("writing");
    setError(null);
    try {
      const res = await fetch(`/api/shows/${showId}/generate`, { method: "POST" });
      const { runId } = await readJson<{ runId: string }>(res, "first-episode-start");
      await watch(runId);
    } catch (e) {
      setStage("failed");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (ready && episode) {
    return (
      <section className="panel first-episode" aria-labelledby="first-episode-title">
        <h2 id="first-episode-title">Your first episode is ready</h2>
        <p>{episode.title}</p>
        <audio controls preload="metadata" src={episode.audio_url!} aria-label={`Audio player: ${episode.title}`} />
        {episode.status === "published" ? (
          <div className="first-episode-actions">
            <ShareButton rssToken={rssToken} title={title} />
            <Link href={`/shows/${showId}/edit#schedule`} className="btn secondary">Get new ones on a schedule</Link>
          </div>
        ) : (
          <p className="muted">
            {episode.status === "scheduled" ? "It comes out at its scheduled time." : "Only you can hear it for now. NEON is holding it for a check before it goes public."}
          </p>
        )}
      </section>
    );
  }

  const at = STEPS.findIndex((s) => s.stage === stage);
  return (
    <section className="panel first-episode" aria-labelledby="first-episode-title">
      <h2 id="first-episode-title">
        {stage === "idle" ? "Make your first episode" : stage === "failed" ? "Your first episode didn't finish" : "Making your first episode"}
      </h2>
      {at >= 0 ? (
        <>
          <ol className="first-episode-steps" role="status">
            {STEPS.map((s, i) => (
              <li key={s.stage} className={i < at ? "is-done" : i === at ? "is-now" : undefined} aria-current={i === at ? "step" : undefined}>
                {s.label}{i < at ? <span className="sr-only"> (done)</span> : null}
              </li>
            ))}
          </ol>
          <p className="muted">This usually takes a few minutes. You can close this page. NEON keeps working, and the episode will be here when you come back.</p>
        </>
      ) : (
        <>
          <p className={stage === "failed" ? "error" : "muted"} role={stage === "failed" ? "alert" : undefined}>
            {stage === "failed" ? error ?? "Something went wrong on our side. Your show is saved." : "Your show is saved. NEON writes the episode and reads it aloud."}
            {error?.includes("/plans") ? <> <Link href="/plans">See plans</Link></> : null}
          </p>
          <button type="button" onClick={() => void start()}>{stage === "failed" ? "Try again" : "Make it now"}</button>
        </>
      )}
    </section>
  );
}
