"use client";

// The player that stays with the listener on every page (app/layout.tsx).
//   phone      a bar above the bottom buttons
//   computer   a small player in a corner, which can be dragged to any corner
// Both open into a bigger one with the seek bar, speed and what's up next.
// Opening, shrinking and moving never touch the sound: that lives outside every
// page, in lib/player-store.ts. The look is app/player.css, and nothing here
// depends on it. It steps aside while the page shows this episode's own controls.

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import PlayIcon from "@/components/PlayIcon";
import ShareButton from "@/components/ShareButton";
import { closeEpisode, clock, cycleSpeed, holdNext, playNext, restorePlayer, seekEpisode, toggleEpisode, toggleStation, usePlayer } from "@/lib/player-store";
import { cornerByKey, FIRST_PLACE, nearestCorner, readPlace, savePlace, type Corner, type Place } from "@/lib/player-place";

const Line = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.4" d={d} /></svg>
);
const UP = "M6 15l6-6 6 6";

/** Keeps the corner player clear of the header and the bottom buttons, whatever their size on this page. */
function useClearOfBars(ref: RefObject<HTMLElement | null>, corner: Corner, shape: string) {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const lay = () => {
      const top = corner.startsWith("top");
      const left = corner.endsWith("left") ? 12 : document.documentElement.clientWidth - 12 - box.offsetWidth;
      // The masthead scrolls away and the row of desks stays: both are headers.
      const taken = [...document.querySelectorAll(top ? ".site-header" : ".bottom-nav")]
        .map((bar) => bar.getBoundingClientRect())
        .filter((bar) => bar.left < left + box.offsetWidth && bar.right > left)
        .map((bar) => (top ? bar.bottom : window.innerHeight - bar.top));
      box.style.setProperty("--edge-gap", `${12 + Math.max(0, ...taken)}px`);
    };
    lay();
    window.addEventListener("resize", lay);
    window.addEventListener("scroll", lay, { passive: true });
    return () => { window.removeEventListener("resize", lay); window.removeEventListener("scroll", lay); };
  }, [ref, corner, shape]);
}

export default function MiniPlayer() {
  const { track, playing, loading, failed, time, duration, speed, onPage, queue, station, waiting, ended } = usePlayer();
  const [place, setPlace] = useState<Place>(FIRST_PLACE);
  const box = useRef<HTMLElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const from = useRef<DOMRect | null>(null);
  // The question at the end shows even over the episode's own page.
  const shown = Boolean(track && (!onPage || ended));
  const open = place.open;
  const listed = open && place.queue && queue.length > 0;

  useEffect(() => { setPlace(readPlace()); restorePlayer(); }, []);
  // The keyboard landed on something under the player: bring it into the open.
  useEffect(() => {
    if (!shown) return;
    const uncover = (event: FocusEvent) => {
      const on = event.target as Element, player = box.current;
      if (!player || player.contains(on)) return;
      const a = on.getBoundingClientRect(), b = player.getBoundingClientRect();
      if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) on.scrollIntoView({ block: "center" });
    };
    document.addEventListener("focusin", uncover);
    return () => document.removeEventListener("focusin", uncover);
  }, [shown]);
  useClearOfBars(box, place.corner, `${shown} ${open} ${listed} ${Boolean(ended)}`);
  // Glide from where it was dropped to its corner.
  useLayoutEffect(() => {
    const was = from.current;
    from.current = null;
    if (!was || !box.current?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const now = box.current.getBoundingClientRect();
    box.current.animate([{ transform: `translate(${was.left - now.left}px, ${was.top - now.top}px)` }, { transform: "none" }], { duration: 180, easing: "ease-out" });
  }, [place]);

  if (!track || !shown) return null;

  const change = (next: Partial<Place>) => {
    const now = { ...place, ...next };
    setPlace(now);
    savePlace(now);
  };
  const moveTo = (corner: Corner) => {
    from.current = box.current?.getBoundingClientRect() ?? null;
    if (box.current) box.current.style.transform = "";
    change({ corner });
  };
  function grab(event: PointerEvent<HTMLButtonElement>) {
    if (event.button) return;
    drag.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function pull(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current && box.current) box.current.style.transform = `translate(${event.clientX - drag.current.x}px, ${event.clientY - drag.current.y}px)`;
  }
  // Let go: the nearest corner takes it. Interrupted: it goes back.
  function drop(event: PointerEvent<HTMLButtonElement>) {
    if (!drag.current || !box.current) return;
    drag.current = null;
    moveTo(event.type === "pointerup" ? nearestCorner(box.current.getBoundingClientRect(), { width: document.documentElement.clientWidth, height: window.innerHeight }) : place.corner);
  }
  function key(event: KeyboardEvent<HTMLButtonElement>) {
    const corner = cornerByKey(place.corner, event.key);
    if (!corner) return;
    event.preventDefault();
    if (corner !== place.corner) moveTo(corner);
  }

  if (ended) return (
    <section ref={box} className="mini-player is-open is-ended" data-corner={place.corner} aria-label="That was the end">
      <Link href={`/episodes/${track.id}`} className="mini-player-open">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="mini-player-art" src={track.art} alt="" width={84} height={84} />
        <span className="mini-player-info">
          <span className="mini-player-subtitle"><span>{track.showTitle}</span></span>
          <span className="mini-player-title">{track.title}</span>
        </span>
      </Link>
      <div className="mini-player-tools">
        <button type="button" onClick={closeEpisode} aria-label="Close the player"><Line d="M6 6l12 12M18 6L6 18" /></button>
      </div>
      <div className="mini-player-ask" onClickCapture={holdNext}>
        <p role="status">Did you like it? Send it to a friend.</p>
        <ShareButton kind="episode" id={track.id} title={track.title} className="btn" />
      </div>
      {queue.length > 0 ? (
        <button type="button" className="mini-player-next" onClick={() => playNext()}>
          {ended.next ? `Next in ${ended.next}` : "Play next"}<span>{queue[0].title}</span>
        </button>
      ) : null}
    </section>
  );

  const progress = duration ? Math.min(100, (time / duration) * 100) : 0;
  const under = failed ? (station ? "We couldn't tune in. Press play to try again." : "The audio didn't load. Press play to try again.")
    : waiting ? "Press play to carry on"
    : track.showTitle;

  return (
    <section ref={box} className={`mini-player${open ? " is-open" : ""}${listed ? " is-listed" : ""}`} data-corner={place.corner} aria-label="Now playing">
      <button type="button" className="mini-player-grip" aria-label={`Move the player. It's at the ${place.corner.replace("-", " ")}. Drag it, or press an arrow key.`}
        onPointerDown={grab} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop} onLostPointerCapture={drop} onKeyDown={key} />
      {!open && !station ? <span className="mini-player-progress" aria-hidden="true" style={{ width: `${progress}%` }} /> : null}
      <Link href={station ? "/live" : `/episodes/${track.id}`} className="mini-player-open">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="mini-player-art" src={track.art} alt="" width={84} height={84} />
        <span className="mini-player-info">
          <span className="mini-player-subtitle">
            <span role={failed || waiting ? "status" : undefined}>{under}</span>
            {station ? <span className="on-air" data-on={station.on} role="img" aria-label={station.on ? "On air" : "Off the air"}>ON AIR</span> : null}
          </span>
          <span className="mini-player-title">{track.title}</span>
          {station && open ? <span className="mini-player-note">{station.dj ? `With ${station.dj} · ` : ""}AI-made music</span> : null}
        </span>
      </Link>
      <div className="mini-player-controls">
        {open && !station ? <button type="button" className="mini-player-btn" onClick={() => seekEpisode(time - 15)} disabled={!duration} aria-label="Back 15 seconds">−15</button> : null}
        <button key="play" type="button" className="player-round" onClick={() => (station ? toggleStation() : toggleEpisode(track))} aria-label={playing ? "Pause" : "Play"} aria-busy={loading}>
          <PlayIcon playing={playing} size={22} />
        </button>
        {open && !station ? (
          <>
            <button type="button" className="mini-player-btn" onClick={() => seekEpisode(time + 15)} disabled={!duration} aria-label="Forward 15 seconds">+15</button>
            <span className="player-time">{clock(time)}</span>
            <input className="player-seek" type="range" min={0} max={duration || 1} step={1} value={Math.min(time, duration || 0)} disabled={!duration} aria-label="Seek" aria-valuetext={`${clock(time)} of ${clock(duration)}`}
              onChange={(e) => seekEpisode(Number(e.currentTarget.value))} style={{ ["--progress" as string]: `${progress}%` }} />
            <button type="button" className="mini-player-btn" onClick={cycleSpeed} aria-label={`Speed ${speed} times. Change speed`}>{speed}×</button>
          </>
        ) : null}
      </div>
      <div className="mini-player-tools">
        <button type="button" className="mini-player-size" onClick={() => change({ open: !open, queue: true })} aria-expanded={open} aria-label={open ? "Make the player small" : "Open the player"}><Line d={UP} /></button>
        <button type="button" onClick={closeEpisode} aria-label="Stop and close the player"><Line d="M6 6l12 12M18 6L6 18" /></button>
      </div>
      {open && queue.length > 0 ? (
        <button type="button" className="mini-player-next" onClick={() => change({ queue: !place.queue })} aria-expanded={listed}>
          Up next<span>{queue[0].title}</span><Line d={UP} size={16} />
        </button>
      ) : null}
      {listed ? (
        <ol className="mini-player-queue" aria-label="Up next">
          {queue.map((next) => (
            <li key={next.id}>
              <button type="button" onClick={() => toggleEpisode(next)}>
                <span>{next.title}</span>
                <small>{next.seconds ? `${Math.max(1, Math.round(next.seconds / 60))} min` : ""}</small>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
