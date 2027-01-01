"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { NarrationMode } from "@/lib/types";
import Spinner from "@/components/Spinner";
import { EPISODE_KINDS } from "@/lib/plan-words";
import { ApiError, makeEpisodeAudio, offersPlans, plainFailure, pollRun, readJson, waitingLine } from "@/components/generation-client";

type Kind = "standard" | "premium";
/** GET /api/me/membership (docs/MEMBERSHIP-CONTRACT.md, section 2). */
type Mine = {
  live: boolean;
  unlimited: boolean;
  standard: { allowed: number | null; left: number | null; resets_at: string | null };
  premium: { open: boolean; unit: "episodes" | "minutes"; allowed: number | null; left: number | null };
};
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export default function GeneratePanel({
  showId,
  narrationMode,
  place,
  title,
}: {
  showId: string;
  narrationMode: NarrationMode;
  /** The top of their own show's page: one button. Under Advanced options: the
   * script alone, to read yourself. Neither: what NEON's staff see on a show
   * with no schedule. */
  place?: "top" | "advanced";
  title?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<NarrationMode>(narrationMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(narrationMode === "external" && place !== "advanced" ? searchParams.get("runId") : null);
  const [runMode, setRunMode] = useState<NarrationMode>(narrationMode);
  const [kind, setKind] = useState<Kind>("standard");
  const [plans, setPlans] = useState(false);
  // The voice's price, when it's paid from voice credit: nothing starts until they say yes.
  const [quote, setQuote] = useState<{ about_cents: number; most_cents: number } | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);

  // What's left today. Read again after each episode: one that never got
  // written gives the allowance back.
  useEffect(() => {
    if (busy) return;
    fetch(`/api/me/membership?show=${encodeURIComponent(showId)}`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<Mine>) : null))
      .then((m) => setMine(m?.live && !m.unlimited ? m : null))
      .catch(() => {});
  }, [busy, showId]);

  useEffect(() => {
    if (!runId) return;
    let active = true;
    setBusy(true);
    (async () => {
      try {
        setProgress("Writing script…");
        const run = await pollRun(runId, fetch, undefined, (r) => { if (active) setProgress(waitingLine(r) ?? "Writing script…"); });
        if (!active) return;
        if (run.status === "failed") throw new Error(`${plainFailure(run.error)} Press the button to try again.`);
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

  async function generate(agreed?: number) {
    setBusy(true);
    setPlans(false);
    setQuote(null);
    setError(null);
    setDone(null);
    setProgress("Starting your episode…");
    try {
      const res = await fetch(`/api/shows/${showId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, kind, ...(agreed ? { voice_credit_cents: agreed } : {}) }),
      });
      const data = await readJson<{ runId: string }>(res, "start-generation");
      // One that's read aloud is followed at the top of the page, then played there.
      // The button keeps turning until that page is up.
      if (place === "top" && (mine || mode === "auto")) return router.push(`/shows/${showId}?runId=${encodeURIComponent(data.runId)}`);
      // Staff can start one, but its progress is for the people who run the show.
      if (!place) {
        setDone("Started. The episode shows up on this page when it's made.");
        setBusy(false);
        return setProgress(null);
      }
      setRunMode(mode);
      setRunId(data.runId);
    } catch (err) {
      if (err instanceof ApiError && err.body.code === "voice_credit" && err.body.quote) setQuote(err.body.quote);
      setPlans(offersPlans(err));
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
      setProgress(null);
    }
  }

  // Members' episodes are always read by NEON.
  if (place === "advanced" && mine) return null;
  return (
    <div className={`panel${place === "top" ? " make-episode" : ""}`}>
      <h2>{place === "advanced" ? "Record it yourself" : place === "top" ? `Make a new episode${title ? ` of ${title}` : ""}` : "Generate an episode"}</h2>
      <p className="muted">
        {place === "advanced"
          ? "NEON writes the script and you read it. Upload your recording from the episode when it's ready."
          : place === "top"
            ? mode === "external" ? "NEON writes the script for you to record." : "NEON writes it and reads it aloud. Your other episodes stay as they are."
            : "Writes a script from your show, then reads it aloud for you (or gives you the script to record yourself)."}
      </p>

      {/* Members' episodes are always read by NEON. */}
      {mine || place ? null : <div style={{ marginTop: 10 }}>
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

      {mine ? (
        <div style={{ marginTop: 10 }}>
          {mine.premium.open && mine.premium.allowed ? (
            <>
              <label htmlFor="kind">Kind of episode</label>
              <select id="kind" aria-describedby="kind-means" value={kind} disabled={busy} onChange={(e) => setKind(e.target.value as Kind)}>
                <option value="standard">{`Standard, ${mine.standard.left ?? 0} left today`}</option>
                <option value="premium">{`Premium, ${mine.premium.left} ${mine.premium.unit} left this month`}</option>
              </select>
            </>
          ) : null}
          <p className="muted" id="kind-means">{EPISODE_KINDS[kind]}</p>
          {mine.standard.left ? (
            <p className="muted">{mine.standard.left === 1 ? "This show has 1 free episode left today." : `This show has ${mine.standard.left} free episodes left today.`}</p>
          ) : mine.standard.resets_at ? (
            <p className="muted">
              Today&apos;s free episode is used. The next one comes {new Date(mine.standard.resets_at).toLocaleString([], { weekday: "long", hour: "numeric", minute: "2-digit" })}.
            </p>
          ) : null}
        </div>
      ) : null}

      <div style={{ marginTop: 12 }}>
        <button onClick={() => void generate()} disabled={busy} aria-busy={busy}>
          {busy
            ? <><Spinner />{progress || "Making it…"}</>
            : mode === "external" && !mine
              ? "Generate script"
              : "Generate episode"}
        </button>
      </div>
      {busy && runId ? <p className="muted" role="status">It usually takes a few minutes. You can leave this page. NEON will keep working on the episode.</p> : null}
      {done ? <p className="muted" style={{ marginTop: 10 }}>✅ {done}</p> : null}
      {error ? <p className="error" role="alert">{error} {plans ? <Link href="/plans">See the plans</Link> : null}</p> : null}
      {quote ? (
        <p>
          This one costs about {money(quote.about_cents)} of your voice credit, and at most {money(quote.most_cents)}.{" "}
          <button type="button" className="secondary" onClick={() => void generate(quote.most_cents)}>Yes, make it</button>
        </p>
      ) : null}
    </div>
  );
}
