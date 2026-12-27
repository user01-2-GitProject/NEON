"use client";

import Link from "next/link";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Bumper, ChannelFeed, FeedEpisode, FeedTurn } from "@/lib/live-channel";
import { shouldFill } from "@/lib/live-fill";
import { GENRES } from "@/lib/genres";
import { EPISODE_PLAY_EVENT } from "@/lib/player-store";
import LiveChat from "@/components/LiveChat";

const HEARTBEAT_MS = 20_000;
const POLL_MS = 4_000;
const MAX_BACKLOG = 6;
// "Still listening?": after this long with no clicks, taps or keys, ask; if
// nobody answers in ANSWER_SECONDS, pause and stop the heartbeat so the
// channel idles and stops calling the model.
const STILL_LISTENING_MS = 30 * 60_000;
const ANSWER_SECONDS = 60;

/** Dev-only override for testing: /live?still_listening=15 asks after 15 s. */
function stillListeningMs(): number {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return STILL_LISTENING_MS;
  const secs = Number(new URLSearchParams(window.location.search).get("still_listening"));
  return Number.isFinite(secs) && secs >= 5 ? secs * 1000 : STILL_LISTENING_MS;
}

type QueueItem = FeedTurn & { air_in: number };
type Playing = { kind: "turn"; turn: FeedTurn } | { kind: "episode"; episode: FeedEpisode } | { kind: "bumper"; bumper: Bumper } | null;

function viewerId(): string {
  const key = "neon_live_viewer";
  try {
    const saved = localStorage.getItem(key);
    if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved;
    const fresh = (crypto.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
    localStorage.setItem(key, fresh);
    return fresh;
  } catch {
    return `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
}

export default function LiveChannelPlayer({ signedIn, isOwner, variant = "page", onSignal, transport }: { transport?: React.Ref<{toggle:()=>void}>; onSignal?: (signal: import("@/app/live/StudioStage").Signal) => void; signedIn: boolean; isOwner: boolean; variant?: "page" | "home" }) {
  const [data, setData] = useState<ChannelFeed | null>(null);
  const [turns, setTurns] = useState<FeedTurn[]>([]);
  const [tunedIn, setTunedIn] = useState(false);
  const [playing, setPlaying] = useState<Playing>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [pollError, setError] = useState<string | null>(null);
  const error = playbackError ?? pollError;
  const [asking, setAsking] = useState<number | null>(null); // seconds left to answer
  const [away, setAway] = useState(false); // stopped for lack of an answer
  const [elsewhere, setElsewhere] = useState(false); // another tab took over
  const tabChannel = useRef<BroadcastChannel | null>(null);
  const tabId = useRef("");
  const awayRef = useRef(false);
  const lastActivity = useRef(Date.now());
  const wasTunedIn = useRef(false);
  const tunedInRef = useRef(false);
  tunedInRef.current = tunedIn;
  const playedSeq = useRef(0);
  const episodeIdx = useRef(0);
  const bumperIdx = useRef(0);
  const fillersInARow = useRef(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const lastSeq = useRef(0);
  const id = useMemo(() => (typeof window === "undefined" ? "" : viewerId()), []);

  const beat = useCallback(async () => {
    if (!id || !tunedInRef.current || awayRef.current || document.visibilityState !== "visible") return;
    await fetch("/api/live/channel/heartbeat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ viewer_id: id }),
    }).catch(() => {});
  }, [id]);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/live/channel?after=${lastSeq.current}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`NEON Live didn't answer (${res.status})`);
      const next = (await res.json()) as ChannelFeed;
      setError(null);
      setData(next);
      setTurns((prev) => {
        const bySeq = new Map(prev.map((t) => [t.seq, t]));
        for (const t of next.turns) bySeq.set(t.seq, t);
        // Lines still waiting for audio come back on the next poll; ask again from the oldest of them.
        const merged = [...bySeq.values()].sort((a, b) => a.seq - b.seq).slice(-60);
        const waiting = merged.find((t) => t.seq > playedSeq.current && !t.audio_url && t.audio_status === "pending");
        lastSeq.current = waiting ? waiting.seq - 1 : merged.at(-1)?.seq ?? lastSeq.current;
        return merged;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void beat().then(poll);
    const hb = setInterval(beat, HEARTBEAT_MS);
    const pl = setInterval(() => {
      if (!awayRef.current && document.visibilityState === "visible") void poll();
    }, POLL_MS);
    return () => {
      clearInterval(hb);
      clearInterval(pl);
    };
  }, [beat, poll]);

  // Any click, tap or key press counts as "still here".
  useEffect(() => {
    const touch = () => {
      lastActivity.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, touch));
  }, []);

  // Ask "Still listening?" after a long quiet spell; stop if nobody answers.
  useEffect(() => {
    const limit = stillListeningMs();
    const timer = setInterval(() => {
      if (awayRef.current || !tunedInRef.current) return;
      setAsking((left) => {
        if (left === null) return Date.now() - lastActivity.current >= limit ? ANSWER_SECONDS : null;
        if (left > 1) return left - 1;
        // No answer: pause and go quiet. The server idles the channel once heartbeats stop.
        wasTunedIn.current = tunedInRef.current;
        audioRef.current?.pause();
        awayRef.current = true;
        setAway(true);
        setTunedIn(false);
        setPlaying(null);
        return null;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // One tab at a time: when another tab tunes in, this one stops, so the
  // listener never hears two copies of the show slightly out of step.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    tabId.current = Math.random().toString(36).slice(2);
    const ch = new BroadcastChannel("neon-live-player");
    ch.onmessage = (e: MessageEvent<{ type: string; id: string }>) => {
      if (e.data?.type !== "playing" || e.data.id === tabId.current || !tunedInRef.current) return;
      audioRef.current?.pause();
      setTunedIn(false);
      setPlaying(null);
      setElsewhere(true);
    };
    tabChannel.current = ch;
    return () => ch.close();
  }, []);

  function stillHere() {
    lastActivity.current = Date.now();
    setAsking(null);
  }

  function comeBack() {
    lastActivity.current = Date.now();
    awayRef.current = false;
    setAway(false);
    void beat().then(poll);
    if (wasTunedIn.current) tuneIn();
  }

  // Media errors can fire both an error event and a rejected play promise.
  // Stop the queue until the listener retries, even if the feed keeps polling.
  const playbackFailed = useCallback(() => {
    if (!tunedInRef.current) return;
    tunedInRef.current = false;
    audioRef.current?.pause();
    setTunedIn(false);
    setPlaying(null);
    setAsking(null);
    setPlaybackError("Audio unavailable. Tune in again to retry.");
  }, []);

  // Pick what to play next whenever the player is free.
  useEffect(() => {
    if (!tunedIn || playing) return;
    const audio = audioRef.current;
    if (!audio) return;
    const start = (src: string) => {
      audio.src = src;
      const requested = audio.src;
      void audio.play().catch((err) => {
        if (audio.src === requested && err?.name !== "AbortError") playbackFailed();
      });
    };
    let backlog = turns.filter((t) => t.seq > playedSeq.current && t.audio_status !== "failed");
    if (backlog.length > MAX_BACKLOG) {
      // Fell behind (tab asleep): jump to the newest few lines.
      playedSeq.current = backlog[backlog.length - MAX_BACKLOG].seq - 1;
      backlog = backlog.slice(-MAX_BACKLOG);
    }
    const nextTurn = backlog[0];
    // The next line isn't out yet (or still has no voice): a commercial beats dead air.
    const fill = () => {
      if (!data || !shouldFill({
        mode: data.mode,
        nextAirIn: data.next_air_in,
        nextLineWaiting: Boolean(nextTurn && !nextTurn.audio_url),
        fillersInARow: fillersInARow.current,
        hasBumpers: (data.bumpers?.length ?? 0) > 0,
      })) return false;
      const bumper = data.bumpers[bumperIdx.current % data.bumpers.length];
      bumperIdx.current += 1;
      fillersInARow.current += 1;
      setPlaying({ kind: "bumper", bumper });
      start(bumper.audio_url);
      return true;
    };
    if (nextTurn) {
      if (!nextTurn.audio_url) {
        fill(); // voice still being made; the poll brings it
        return;
      }
      fillersInARow.current = 0;
      setPlaying({ kind: "turn", turn: nextTurn });
      start(nextTurn.audio_url);
      return;
    }
    const hostsAway = data && (data.mode === "episodes" || data.mode === "off") && data.next_air_in === null;
    if (hostsAway && data.episodes.length > 0) {
      const episode = data.episodes[episodeIdx.current % data.episodes.length];
      episodeIdx.current += 1;
      setPlaying({ kind: "episode", episode });
      start(episode.audio_url);
      return;
    }
    fill();
  }, [tunedIn, playing, turns, data, playbackFailed]);

  // A host line arriving cuts an episode short: live beats replay.
  useEffect(() => {
    if (playing?.kind === "episode" && turns.some((t) => t.seq > playedSeq.current && t.audio_url && t.segment)) {
      audioRef.current?.pause();
      setPlaying(null);
    }
  }, [turns, playing]);

  function finished() {
    if (playing?.kind === "turn") playedSeq.current = Math.max(playedSeq.current, playing.turn.seq);
    setPlaying(null);
  }

  function tuneIn() {
    setPlaybackError(null);
    lastActivity.current = Date.now();
    // Start from what's airing now, not the whole history.
    const recent = turns.filter((t) => t.air_at && Date.now() - new Date(t.air_at).getTime() < 20_000);
    playedSeq.current = recent.length ? recent[0].seq - 1 : turns.at(-1)?.seq ?? 0;
    tunedInRef.current = true;
    setTunedIn(true);
    void beat();
    setElsewhere(false);
    tabChannel.current?.postMessage({ type: "playing", id: tabId.current });
  }

  function tuneOut() {
    setAsking(null);
    tunedInRef.current = false;
    audioRef.current?.pause();
    setTunedIn(false);
    setPlaying(null);
  }

  // A podcast episode started in the site-wide player: one thing at a time.
  useEffect(() => {
    const onEpisode = () => { if (tunedInRef.current) tuneOut(); };
    window.addEventListener(EPISODE_PLAY_EVENT, onEpisode);
    return () => window.removeEventListener(EPISODE_PLAY_EVENT, onEpisode);
  }, []);

  // While listening, the badge follows the audio too (lead-in = warming up).
  const playingLeadIn = playing?.kind === "turn" && playing.turn.segment === "leadin";
  const mode = playingLeadIn ? "warming" : data?.mode ?? "warming";
  // While listening, captions follow the audio rather than the schedule.
  const heardUpTo = tunedIn ? (playing?.kind === "turn" ? playing.turn.seq : playedSeq.current) : Infinity;
  const heard = turns.filter((t) => t.seq <= heardUpTo);
  const captions = heard.filter((t) => t.segment !== "leadin").slice(-3);
  const leadIn = heard.filter((t) => t.segment === "leadin").slice(-1)[0];
  const showLeadIn = mode === "warming" || (playing?.kind === "turn" && playing.turn.segment === "leadin");
  // Until the first poll answers we don't know what's on, so don't claim the
  // hosts are warming up (it is often a replay).
  const badge = data || playingLeadIn ? { live: "ON AIR", warming: "WARMING UP", episodes: "NEON REPLAY", off: "OFF AIR" }[mode] : "TUNING IN";
  const art = data?.episodes.map((e) => e.image_url).filter(Boolean) as string[] | undefined;
  // A scheduled live on air takes over the LIVE window (PLAN.md L2).
  const special = data?.special ?? null;

  useImperativeHandle(transport,()=>({toggle:tunedIn?tuneOut:tuneIn}));

  // The optional studio follows the same audio element as the listener.
  const [audible, setAudible] = useState(false);
  const speaker = playing?.kind === "turn" ? playing.turn.speaker : undefined;
  const episode = playing?.kind === "episode" ? playing.episode : undefined;
  useEffect(() => {
    onSignal?.({badge, tuned:tunedIn, error, active: audible && tunedIn && !!playing, speaker,
      title:episode?.title ?? special?.title, art:episode?.image_url ?? undefined});
  }, [onSignal, badge, error, audible, tunedIn, playing, speaker, episode, special]);

  // Home page: the big clean player. Just the play button; no lettering. Same playback as /live.
  if (variant === "home") {
    return (
      <div className={`home-live-feature home-live-player${tunedIn ? " is-playing" : ""}${mode === "live" ? " is-on-air" : ""}`}>
        <button
          type="button"
          className="home-live-playbtn"
          aria-label={tunedIn ? "Pause NEON Live" : "Play NEON Live"}
          aria-pressed={tunedIn}
          onClick={tunedIn ? tuneOut : tuneIn}
        />
        {error ? <p className="home-live-note" role="status">{error}</p> : elsewhere ? <p className="home-live-note" role="status">Playing in another tab.</p> : null}
        {asking !== null ? (
          <div className="live-still" role="alertdialog" aria-modal="true" aria-labelledby="live-still-title">
            <p id="live-still-title" className="live-still-title">Still listening?</p>
            <p className="live-still-sub">NEON Live pauses in {asking}s to save energy.</p>
            <button type="button" className="live-stage-cta" onClick={stillHere} autoFocus>Yes, keep playing</button>
          </div>
        ) : null}
        {away ? (
          <div className="live-still" role="dialog" aria-labelledby="live-away-title">
            <p id="live-away-title" className="live-still-title">Paused</p>
            <p className="live-still-sub">We paused NEON Live because nobody answered. Pick up where it is now.</p>
            <button type="button" className="live-stage-cta" onClick={comeBack} autoFocus>I&apos;m back</button>
          </div>
        ) : null}
        <audio ref={audioRef} onPlaying={() => setAudible(true)} onPause={() => setAudible(false)} onWaiting={() => setAudible(false)} onLoadStart={() => setAudible(false)} onEnded={finished} onError={playbackFailed} preload="auto" />
      </div>
    );
  }

  return (
    <>
      <section className={`live-stage ${mode === "live" ? "is-on-air" : "is-off-air"}`} aria-label="NEON Live player">
        <span className={`live-stage-badge${mode === "live" ? " on" : ""}`}>
          <span className="live-stage-dot" aria-hidden="true" /> {badge}
        </span>
        {data ? <span className="live-stage-viewers">{data.viewers} listening</span> : null}

        <div className="live-stage-body">
          {showLeadIn ? (
            <>
              <div className="live-leadin-art" aria-hidden="true">
                {Array.from(new Set(art ?? [])).slice(0, 3).map((src) => <img key={src} src={src} alt="" />)}
              </div>
              <h1 className="live-stage-title">{special ? `NEON Live · ${special.title}` : "NEON Live"}</h1>
              <p className="live-stage-sub">
                {special?.topic ?? leadIn?.text ?? (data ? `Today: ${data.genre_label ?? "News"}. The hosts are getting ready…` : "Checking what's on…")}
              </p>
            </>
          ) : mode === "live" ? (
            <>
              <h1 className="live-stage-title">NEON Live · {special?.title ?? data?.genre_label}</h1>
              {special?.topic ? <p className="live-stage-sub live-special-topic">{special.topic}</p> : null}
              <div className="live-captions" aria-live="polite">
                {captions.length === 0 ? (
                  <p className="live-caption muted-light">The hosts are about to start…</p>
                ) : (
                  captions.map((t) => (
                    <p key={t.id} className={`live-caption${playing?.kind === "turn" && playing.turn.id === t.id ? " speaking" : ""}`}>
                      <strong>{t.speaker}:</strong> {t.text}
                    </p>
                  ))
                )}
              </div>
            </>
          ) : (
            <>
              <div className="live-signal" aria-hidden="true">
                <span /><span /><span /><span /><span /><span /><span />
              </div>
              <h1 className="live-stage-title episode-title-text">{playing?.kind === "episode" ? playing.episode.title : "NEON Replay"}</h1>
              <p className="live-stage-sub">
                {playing?.kind === "episode" ? <span className="show-title-text">{playing.episode.show_title}</span> : "The latest NEON episodes, back to back."}
              </p>
            </>
          )}

          <div className="live-stage-actions">
            {tunedIn ? (
              <button type="button" className="live-stage-cta" onClick={tuneOut}>❚❚ Pause</button>
            ) : (
              <>
                <button type="button" className="live-stage-cta" onClick={tuneIn}>▶ {elsewhere ? "Play here instead" : "Tune in"}</button>
                {elsewhere ? <p className="live-stage-note" role="status">Playing in another tab.</p> : null}
              </>
            )}
            {data ? (
              <Link className="live-stage-link" href={signedIn ? `/live/${data.session_id}` : `/login?next=${encodeURIComponent(`/live/${data.session_id}`)}`}>
                {signedIn ? "Join the conversation" : "Sign in to join"}
              </Link>
            ) : null}
          </div>
          {data?.notice && mode !== "live" ? <p className="live-stage-note">{data.notice}</p> : null}
          {error ? <p className="live-stage-note">{error}</p> : null}
        </div>
        {asking !== null ? (
          <div className="live-still" role="alertdialog" aria-modal="true" aria-labelledby="live-still-title">
            <p id="live-still-title" className="live-still-title">Still listening?</p>
            <p className="live-still-sub">NEON Live pauses in {asking}s to save energy.</p>
            <button type="button" className="live-stage-cta" onClick={stillHere} autoFocus>Yes, keep playing</button>
          </div>
        ) : null}
        {away ? (
          <div className="live-still" role="dialog" aria-labelledby="live-away-title">
            <p id="live-away-title" className="live-still-title">Paused</p>
            <p className="live-still-sub">We paused NEON Live because nobody answered. Pick up where it is now.</p>
            <button type="button" className="live-stage-cta" onClick={comeBack} autoFocus>I&apos;m back</button>
          </div>
        ) : null}
        <audio ref={audioRef} onPlaying={() => setAudible(true)} onPause={() => setAudible(false)} onWaiting={() => setAudible(false)} onLoadStart={() => setAudible(false)} onEnded={finished} onError={playbackFailed} preload="auto" />
      </section>

      {data ? (
        <LiveChat
          messages={data.chat ?? []}
          access={data.chat_access ?? (signedIn ? "subscribe" : "read")}
          onPosted={(m) => setData((d) => (d ? { ...d, chat: [...(d.chat ?? []).filter((x) => x.id !== m.id), m] } : d))}
          onModerated={(hidden) => {
            if (hidden !== null) setData((d) => (d ? { ...d, chat: (d.chat ?? []).filter((x) => x.id !== hidden) } : d));
            void poll();
          }}
        />
      ) : null}

      {isOwner && data ? <ChannelControls data={data} onChange={(next) => setData(next)} /> : null}
    </>
  );
}

function ChannelControls({ data, onChange }: { data: ChannelFeed; onChange: (d: ChannelFeed) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [delay, setDelay] = useState("");

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/live/channel", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Failed (${res.status})`);
      onChange(json as ChannelFeed);
      setMsg("Saved.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const queue = (data.queue ?? []) as QueueItem[];
  return (
    <section className="panel live-controls" aria-label="NEON Live controls">
      <h2>Channel controls</h2>
      <div className="live-controls-row">
        <label>
          Genre{" "}
          <select value={data.genre} disabled={busy} onChange={(e) => patch({ genre: e.target.value })}>
            {GENRES.map((g) => <option key={g.slug} value={g.slug}>{g.label}</option>)}
          </select>
        </label>
        <label>
          Delay (seconds){" "}
          <input type="number" min={0} max={900} placeholder="90" value={delay} onChange={(e) => setDelay(e.target.value)} style={{ width: 80 }} />
          <button type="button" className="btn secondary" disabled={busy || delay === ""} onClick={() => patch({ delay_seconds: Number(delay) })}>Set</button>
        </label>
        {data.mode === "off" ? (
          <button type="button" className="btn" disabled={busy} onClick={() => patch({ enabled: true })}>Turn hosts on</button>
        ) : (
          <button type="button" className="btn danger" disabled={busy} onClick={() => patch({ enabled: false })}>Kill switch: hosts off</button>
        )}
      </div>
      <h3>Up next ({queue.length})</h3>
      {queue.length === 0 ? (
        <p className="muted">Nothing queued.</p>
      ) : (
        <ul className="live-queue">
          {queue.map((q) => (
            <li key={q.id}>
              <span className="muted">in {q.air_in}s</span> <strong>{q.speaker}:</strong> {q.text}
              <button type="button" className="btn secondary" disabled={busy} onClick={() => patch({ drop_turn_id: q.id })}>Drop</button>
            </li>
          ))}
        </ul>
      )}
      {queue.length > 0 ? <button type="button" className="btn secondary" disabled={busy} onClick={() => patch({ flush: true })}>Drop all queued</button> : null}
      {msg ? <p className="muted">{msg}</p> : null}
    </section>
  );
}
