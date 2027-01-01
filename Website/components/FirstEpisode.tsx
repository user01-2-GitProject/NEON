"use client";

// The top of a show's page, for the person who runs it: what's happening with
// the episode they just asked for, then a button to play it. A brand-new show
// opens with it too.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { makeEpisodeAudio, offersPlans, plainFailure, pollRun, readJson, waitingLine } from "@/components/generation-client";
import { MakeAudioButton } from "@/components/EpisodesPanel";
import ShareButton from "@/components/ShareButton";
import { toggleEpisode, useEpisode } from "@/lib/player-store";
import type { Episode, Run } from "@/lib/types";

type Stage = "idle" | "writing" | "recording" | "failed" | "held";
/** It has ended without an episode, so it must never look like one still going. */
const over = (run: Pick<Run, "status">) => !["running", "queued", "done"].includes(run.status);
const STEPS: { stage: Stage; label: string }[] = [
  { stage: "writing", label: "Looking things up, writing the script and checking it" },
  { stage: "recording", label: "Reading it aloud" },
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

/** A clock that ticks, so there is always something moving, even on a phone set
 * to show no animations. */
function TimeSoFar({ since }: { since: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  // A recording picked up again hours later would count from the first try.
  if (now === null || now - Date.parse(since) > 3_600_000) return null;
  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  const minutes = Math.floor(seconds / 60);
  return <p className="first-episode-clock">Working for {minutes ? `${minutes} min ` : ""}{seconds % 60} sec so far</p>;
}

export default function FirstEpisode({ showId, title, art, run, episode, asked = false, mayOverride = false }: {
  showId: string;
  title: string;
  art: string;
  /** The run to follow, if any. */
  run: (Pick<Run, "id" | "status" | "episode_id" | "error"> & { started_at?: string }) | null;
  /** The episode that run made, or a new show's only one. */
  episode: Pick<Episode, "id" | "title" | "status" | "audio_url"> | null;
  /** They just pressed the button, so bring this into view. */
  asked?: boolean;
  /** The site owner, who may have a script read aloud that did not pass its checks. */
  mayOverride?: boolean;
}) {
  const router = useRouter();
  const { playing, loading } = useEpisode(episode?.id ?? "");
  const ready = Boolean(episode?.audio_url);
  const [stage, setStage] = useState<Stage>(!run ? "idle" : over(run) ? "failed" : run.episode_id ? "recording" : "writing");
  const [error, setError] = useState<string | null>(run && over(run) ? run.error : null);
  const [since, setSince] = useState(run?.started_at ?? null);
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
      const { held } = await makeEpisodeAudio(id, runId, patientFetch);
      if (!live.current) return;
      if (held) setStage("held");
      router.refresh();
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
    if (asked) window.scrollTo(0, 0);
    if (!ready && run && !over(run)) void watch(run.id, run.episode_id);
    return () => { live.current = false; };
    // Only what the page loaded with; later runs start from the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    setSince(new Date().toISOString());
    // A script that's already written only needs its audio, which is free to retry.
    if (latest.current?.episodeId) return watch(latest.current.id, latest.current.episodeId);
    setStage("writing");
    setError(null);
    try {
      const res = await fetch(`/api/shows/${showId}/generate`, { method: "POST" });
      const { runId } = await readJson<{ runId: string }>(res, "first-episode-start");
      if (runId === run?.id) return await watch(runId);
      // The page follows the new one from here.
      router.replace(`/shows/${showId}?runId=${encodeURIComponent(runId)}`);
    } catch (e) {
      setStage("failed");
      setPlans(offersPlans(e));
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (ready && episode) {
    return (
      <>
      <section className="panel first-episode" aria-labelledby="first-episode-title">
        <h2 id="first-episode-title">Your episode is ready</h2>
        <p>{episode.title}</p>
        <button type="button" aria-busy={loading} onClick={() => toggleEpisode({ id: episode.id, src: episode.audio_url!, title: episode.title, showTitle: title, art })}>
          {playing ? "❚❚ Pause" : "▶ Play episode"}
        </button>
        <p><Link href={`/shows/${showId}/lines`}>Change anything about this show</Link></p>
        {episode.status === "published" ? (
          <div className="first-episode-actions">
            <Link href={`/shows/${showId}/edit#schedule`} className="btn secondary">Get new ones on a schedule</Link>
          </div>
        ) : (
          <p className="muted">
            {episode.status === "scheduled" ? "It comes out at its scheduled time." : "Only you can hear it for now. NEON is holding it for a check before it goes public."}
          </p>
        )}
      </section>
      {episode.status === "published" ? (
        <section className="share-nudge" aria-labelledby="share-nudge-title">
          <h2 id="share-nudge-title">Tell people about it</h2>
          <p>NEON can make a short video of the best part.</p>
          <Link href={`/episodes/${episode.id}/clip`} className="btn">Make my clip</Link>
          <ShareButton kind="episode" id={episode.id} title={episode.title} label="Share the episode" className="btn secondary" clip={`/episodes/${episode.id}/clip`} />
        </section>
      ) : null}
      </>
    );
  }

  const at = STEPS.findIndex((s) => s.stage === stage);
  return (
    <section className="panel first-episode" aria-labelledby="first-episode-title">
      <h2 id="first-episode-title">
        {stage === "idle" ? "Generate your first episode" : stage === "failed" ? "Your episode didn't get made" : stage === "held" ? "Your script is waiting for a check" : "Your episode is being made"}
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
          <div className="working-bar" aria-hidden="true" />
          {waiting ? <p role="status"><strong>{waiting}</strong></p> : since ? <TimeSoFar since={since} /> : null}
          <p className="muted">{waiting ? null : "It usually takes about ten minutes. "}You can close this page. NEON keeps working, and the episode will be here when you come back.</p>
        </>
      ) : stage === "held" ? (
        <>
          <p>NEON wrote it but hasn&apos;t read it aloud, because it didn&apos;t pass its checks yet. The script is further down this page.</p>
          {mayOverride && latest.current?.episodeId ? (
            <>
              <p className="muted">You can have it read aloud as it is. It stays a draft until you publish it.</p>
              <MakeAudioButton episodeId={latest.current.episodeId} held />
            </>
          ) : null}
        </>
      ) : (
        <>
          <p className={stage === "failed" ? "error" : "muted"} role={stage === "failed" ? "alert" : undefined}>
            {stage === "failed" ? plainFailure(error) : "Your show is saved. NEON writes the episode and reads it aloud."}
            {error && plans ? <> <Link href="/plans">See the plans</Link></> : null}
          </p>
          {stage === "failed" && !plans ? <p>{latest.current?.episodeId ? "The script is saved, so NEON only has to read it aloud." : "Your show and your changes are saved."} Press Try again.</p> : null}
          <button type="button" onClick={() => void start()}>{stage === "failed" ? "Try again" : "Generate episode"}</button>
        </>
      )}
    </section>
  );
}
