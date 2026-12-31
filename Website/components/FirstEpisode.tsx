"use client";

// The top of a brand-new show's page, for the person who made it: what's
// happening with their first episode right now, then the episode itself.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { makeEpisodeAudio, offersPlans, pollRun, readJson, waitingLine } from "@/components/generation-client";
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

export default function FirstEpisode({ showId, title, run, episode }: {
  showId: string;
  title: string;
  /** The newest run, if any. */
  run: Pick<Run, "id" | "status" | "episode_id" | "error"> | null;
  /** The show's only episode, if it has one. */
  episode: Pick<Episode, "id" | "title" | "status" | "audio_url"> | null;
}) {
  const router = useRouter();
  const ready = Boolean(episode?.audio_url);
  const [stage, setStage] = useState<Stage>(!run ? "idle" : run.status === "failed" ? "failed" : run.episode_id ? "recording" : "writing");
  const [error, setError] = useState<string | null>(run?.status === "failed" ? run.error : null);
  const [plans, setPlans] = useState(Boolean(run?.error?.includes("/plans")));
  /** Its place in line, while it waits its turn. */
  const [waiting, setWaiting] = useState<string | null>(null);
  const live = useRef(true);
  const watching = useRef<string | null>(null);
  // The run a retry should pick up, so a script that exists isn't written (and counted) twice.
  const latest = useRef(run ? { id: run.id, episodeId: run.episode_id } : null);

  const watch = useCallback(async (runId: string, episodeId?: string | null) => {
    if (watching.current === runId) return;
    watching.current = runId;
    setError(null);
    try {
      let id = episodeId;
      if (!id) {
        setStage("writing");
        const result = await pollRun(runId, patientFetch, undefined, (r) => { if (live.current) setWaiting(waitingLine(r)); });
        if (live.current) setWaiting(null);
        if (result.status === "failed" || !result.episodeId) throw new Error(result.error || "The script didn't come through.");
        id = result.episodeId;
        latest.current = { id: runId, episodeId: id };
      }
      if (!live.current) return;
      setStage("recording");
      await makeEpisodeAudio(id, runId, patientFetch);
      if (live.current) router.refresh();
    } catch (e) {
      if (!live.current) return;
      setWaiting(null);
      setStage("failed");
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      watching.current = null;
    }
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
      setPlans(offersPlans(e));
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (ready && episode) {
    return (
      <section className="panel first-episode" aria-labelledby="first-episode-title">
        <h2 id="first-episode-title">Your first episode is ready</h2>
        <p>{episode.title}</p>
        <p><Link href={`/shows/${showId}/lines`}>Change anything about this show</Link></p>
        <audio controls preload="metadata" src={episode.audio_url!} aria-label={`Audio player: ${episode.title}`} />
        {episode.status === "published" ? (
          <div className="first-episode-actions">
            <ShareButton kind="show" id={showId} title={title} />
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
          {waiting ? <p role="status"><strong>{waiting}</strong></p> : null}
          <p className="muted">{waiting ? null : "This usually takes a few minutes. "}You can close this page. NEON keeps working, and the episode will be here when you come back.</p>
        </>
      ) : (
        <>
          <p className={stage === "failed" ? "error" : "muted"} role={stage === "failed" ? "alert" : undefined}>
            {stage === "failed" ? error ?? "Something went wrong on our side. Your show is saved." : "Your show is saved. NEON writes the episode and reads it aloud."}
            {error && plans ? <> <Link href="/plans">See the plans</Link></> : null}
          </p>
          <button type="button" onClick={() => void start()}>{stage === "failed" ? "Try again" : "Make it now"}</button>
        </>
      )}
    </section>
  );
}
