"use client";
// The public LIVE page: the studio desk saved in the studio editor, shown as a
// still picture above the player. The screens on the desk follow the player
// (on-air badge, episode title, cover art); nothing on it can be moved here.
// A recorded live ("Previously recorded live", PLAN.md L4) plays in a player
// laid over the desk; closing it puts the desk back.
import { useEffect, useRef, useState } from "react";
import LiveChannelPlayer from "@/components/LiveChannelPlayer";
import { REPLAY_EVENT, REPLAY_TAG, posterUrl, replayDay, replayLength, type ReplayCard } from "@/components/LiveReplays";
import { EPISODE_PLAY_EVENT, toggleStation, usePlayer } from "@/lib/player-store";
import type { StationNow } from "@/lib/station";
import StationDesk from "./StationDesk";
import type { Studio } from "@/lib/live-studio";
import { StudioStage, type Signal } from "./StudioStage";
import styles from "./live-desk-prototype.module.css";

const EIGHTH_NOTE = "M10 2h2c.4 3.6 6.5 4.6 6.5 9.5 0 1.7-.7 3.2-1.7 4.3.6-3.8-2-5.6-4.8-6.3V18a4 3.2 0 1 1-2-2.8z";
const BEAMED_NOTES = "M8 5 21 2v14.5a3.6 2.9 0 1 1-2-2.6V7.2L10 9.3V19a3.6 2.9 0 1 1-2-2.6z";

export default function LiveDeskView({
  studio,
  signedIn,
  isOwner,
  title,
  art,
  station,
  stationTest = false,
  comingSoon = false,
}: {
  /** What the music station is playing. Without it the page is the talk channel, as before. */
  station?: Extract<StationNow, { on: true }> | null;
  stationTest?: boolean;
  studio: Studio;
  signedIn: boolean;
  isOwner: boolean;
  title?: string;
  art?: string;
  /** Say music is on its way, in place of the player and chat. */
  comingSoon?: boolean;
}) {
  const [talk, setSignal] = useState<Signal>({ badge: "STANDBY", active: false });
  const player = usePlayer();
  const tuned = Boolean(player.station && player.playing);
  const signal: Signal = station
    ? { badge: tuned && player.cue?.kind === "live" ? "LIVE NOW" : "ON AIR", active: tuned, tuned, title: player.cue?.title ?? station.now.title, speaker: player.station?.dj ?? station.dj ?? undefined }
    : talk;
  const [replay, setReplay] = useState<ReplayCard | null>(null);
  const [showStudio, setShowStudio] = useState(false);
  const transport = useRef<{ toggle: () => void }>(null);
  const frame = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent<ReplayCard>).detail;
      if (!detail?.id) return;
      setReplay(detail);
    };
    window.addEventListener(REPLAY_EVENT, open);
    return () => window.removeEventListener(REPLAY_EVENT, open);
  }, []);

  useEffect(() => {
    if (!replay) return;
    frame.current?.scrollIntoView({ block: "start" });
    closeButton.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setReplay(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [replay]);

  // One thing at a time: the channel stops while a replay plays.
  const quietTheChannel = () => window.dispatchEvent(new Event(EPISODE_PLAY_EVENT));
  const length = replay ? replayLength(replay.duration_seconds) : null;

  return (
    <>
      <header className={`radio-banner${comingSoon ? " radio-banner-soon" : ""}`}>
        {comingSoon ? (
          // Music notes drifting up out of the radio. Drawn, so they look the same everywhere.
          <div className="radio-notes" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => (
              <svg key={n} viewBox="0 0 24 24">
                <path d={n % 2 ? EIGHTH_NOTE : BEAMED_NOTES} />
              </svg>
            ))}
          </div>
        ) : null}
        <div className="radio-face">
          <p className="radio-signal" data-active={signal.active}>{comingSoon ? "NEON LIVE" : signal.badge}</p>
          <h1>{comingSoon ? "Music, coming soon" : "NEON Live"}</h1>
          {comingSoon ? (
            <>
              <p className="radio-soon">Soul and funk in the morning. Indie and electronic in the evening. Jazz and ambient after midnight.</p>
              <div className="live-signal" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5, 6].map((bar) => <span key={bar} />)}
              </div>
            </>
          ) : (
          <div className="radio-controls">
            <button type="button" disabled={!!replay} onClick={() => (station ? toggleStation() : transport.current?.toggle())}>
              {signal.tuned ? "Pause" : "Tune in"}
            </button>
            <button type="button" aria-expanded={showStudio} aria-controls="radio-studio" onClick={() => setShowStudio(!showStudio)}>
              {showStudio ? "Hide studio" : "View studio"}
            </button>
          </div>
          )}
        </div>
      </header>
      <div id="radio-studio" hidden={!showStudio && !replay} ref={frame} className="live-desk-frame">
        <div className={`${styles.prototype} live-desk-still`} aria-hidden inert>
          <StudioStage
            set={studio}
            selected={-1}
            select={() => {}}
            preview
            snap={false}
            move={() => {}}
            signal={{ ...signal, title: signal.title || title, art: signal.art || art }}
          />
        </div>
        {replay ? (
          <div className="live-replay-overlay" role="dialog" aria-label={`${REPLAY_TAG}: ${replay.title}`}>
            <div className="live-replay-overlay-bar">
              <span className="live-replay-tag">{REPLAY_TAG}</span>
              {replay.status !== "approved" ? <span className="live-replay-tag live-replay-tag-draft">Draft</span> : null}
              <button ref={closeButton} type="button" className="btn secondary live-replay-close" onClick={() => setReplay(null)} aria-label="Close the replay">
                Close
              </button>
            </div>
            <video
              key={replay.id}
              className="live-replay-video"
              src={`/api/live/replays/${replay.id}/video`}
              poster={replay.has_poster ? posterUrl(replay.id) : undefined}
              controls
              autoPlay
              playsInline
              preload="metadata"
              onPlay={quietTheChannel}
            />
            <div className="live-replay-overlay-caption">
              <strong className="show-title-text">{replay.title}</strong>
              <span className="muted">
                {[replay.topic, replayDay(replay), length].filter(Boolean).join(" · ")}
              </span>
            </div>
          </div>
        ) : null}
      </div>
      {station ? <StationDesk first={station} test={stationTest} /> : comingSoon ? null : <LiveChannelPlayer signedIn={signedIn} isOwner={isOwner} onSignal={setSignal} transport={transport} />}
    </>
  );
}
