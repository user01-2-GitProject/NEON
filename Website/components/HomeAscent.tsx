"use client";

import { Cinzel } from "next/font/google";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

// The opening title matches SPQR's launch screen: same letters, gold and spacing.
const cinzel = Cinzel({ subsets: ["latin"], preload: false, display: "block" });
const seen = "neon:ascent-seen";

// The film fills the screen, so a phone sees only a tall slice of it: the middle,
// except while the two hosts are on. Then it goes from her face to his.
// [seconds into the film, middle of the slice: 0 is the left edge, 1 the right]
const WIDE = 910 / 512;
const LOOK = [[12.6, .5], [13.2, .36], [15.2, .35], [17.2, .7], [18.7, .77], [19.3, .79], [19.9, .5]];

function lookAt(time: number) {
  const next = LOOK.findIndex(([at]) => at > time);
  if (next < 1) return .5;
  const [[from, a], [to, b]] = [LOOK[next - 1], LOOK[next]];
  return a + (b - a) * (time - from) / (to - from);
}

export default function HomeAscent({ enteredAtHome, asked, onAsked }: { enteredAtHome: boolean; asked: boolean; onAsked: () => void }) {
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [source, setSource] = useState("");
  const film = useRef<HTMLVideoElement>(null);
  const tour = useRef<HTMLDivElement>(null);
  const opening = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    // Opens still: scrolling moves the film, and playing it is up to the visitor.
    const open = () => {
      setPlaying(false);
      setVisible(true);
      window.scrollTo(0, 0);
    };
    try {
      if (enteredAtHome && !motion.matches && !location.hash && !location.search && !scrollY && !localStorage.getItem(seen)) {
        localStorage.setItem(seen, "1");
        open();
      }
    } catch {}
    const changed = () => {
      if (motion.matches) finish();
    };
    window.addEventListener("neon:replay-ascent", open);
    motion.addEventListener("change", changed);
    return () => {
      window.removeEventListener("neon:replay-ascent", open);
      motion.removeEventListener("change", changed);
    };
  }, [enteredAtHome]);

  // The logo was pressed. With reduced motion it is a plain way home.
  useEffect(() => {
    if (!asked) return;
    onAsked();
    window.scrollTo(0, 0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setPlaying(false);
    setVisible(true);
  }, [asked, onAsked]);

  function finish() {
    setSource("");
    setPlaying(false);
    setVisible(false);
  }

  useLayoutEffect(() => {
    if (!visible) return;
    window.scrollTo(0, 0);
    const controller = new AbortController();
    let url = "";
    fetch("/brand/ascent/intro.mp4", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Intro unavailable");
        return response.blob();
      })
      .then(blob => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSource(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          window.scrollTo(0, 0);
          finish();
        }
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [visible]);

  useLayoutEffect(() => {
    if (!visible) return;
    const root = tour.current!;
    const video = film.current!;
    const stage = video.parentElement!;
    let frame = 0;
    let revealStart = 0;

    function aim() {
      const slice = stage.offsetWidth / stage.offsetHeight / WIDE;
      const left = slice < 1 ? (lookAt(video.currentTime) - slice / 2) / (1 - slice) : .5;
      video.style.objectPosition = `${Math.max(0, Math.min(1, left)) * 100}% 50%`;
    }

    function sync() {
      const height = root.offsetHeight;
      const distance = height - stage.offsetHeight;
      if (scrollY >= height - 1) {
        const remaining = Math.max(0, scrollY - height);
        finish();
        window.scrollTo(0, remaining);
        return;
      }
      opening.current!.style.opacity = String(Math.max(0, 1 - scrollY / (stage.offsetHeight * .6)));
      stage.style.clipPath = `inset(0 0 ${Math.max(0, scrollY - distance)}px)`;
      if (playing || video.seeking || !Number.isFinite(video.duration)) return;
      const time = Math.max(0, Math.min(1, scrollY / distance)) * video.duration;
      if (Math.abs(video.currentTime - time) > 1 / 60) video.currentTime = time;
      aim();
    }

    function advance(now: number) {
      aim();
      const distance = root.offsetHeight - stage.offsetHeight;
      if (video.ended || scrollY >= distance) {
        if (!revealStart) revealStart = now - Math.max(0, scrollY - distance) / stage.offsetHeight * 2500;
        const reveal = Math.min(1, (now - revealStart) / 2500);
        window.scrollTo(0, distance + reveal * stage.offsetHeight);
        if (reveal === 1) return;
      } else if (video.duration) {
        window.scrollTo(0, distance * video.currentTime / video.duration);
      }
      frame = requestAnimationFrame(advance);
    }

    // Nobody pressed Play: whatever starts the film, it stops again.
    const still = () => {
      if (video.paused) return;
      video.pause();
      sync();
    };
    const wake = () => void video.play().catch(() => {});
    const pause = () => setPlaying(false);
    function interrupt(event: KeyboardEvent) {
      if (["ArrowDown", "ArrowUp", "PageUp", "PageDown", "Home", "End", "Escape"].includes(event.key)) pause();
    }
    if (playing) {
      if (source && scrollY < root.offsetHeight - stage.offsetHeight) {
        video.play().catch(error => {
          if (error.name !== "AbortError") pause();
        });
      }
      frame = requestAnimationFrame(advance);
      window.addEventListener("wheel", pause);
      window.addEventListener("touchmove", pause);
      window.addEventListener("keydown", interrupt);
    } else if (source) {
      // iPhones don't draw a film that has never played, so the first touch
      // wakes it and it stops at once. Nothing plays before that.
      video.addEventListener("playing", still);
      video.addEventListener("timeupdate", still);
      window.addEventListener("touchstart", wake, { once: true, passive: true });
    }
    sync();
    video.addEventListener("loadedmetadata", sync);
    video.addEventListener("seeked", sync);
    window.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      cancelAnimationFrame(frame);
      video.pause();
      video.removeEventListener("playing", still);
      video.removeEventListener("timeupdate", still);
      window.removeEventListener("touchstart", wake);
      video.removeEventListener("loadedmetadata", sync);
      video.removeEventListener("seeked", sync);
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener("wheel", pause);
      window.removeEventListener("touchmove", pause);
      window.removeEventListener("keydown", interrupt);
    };
  }, [visible, playing, source]);

  if (!visible) return null;
  return (
    <div className="ascent" ref={tour}>
      <div className="ascent-stage" role="region" aria-label="The Ascent, a tour of NEON headquarters">
        <video
          ref={film}
          src={source || undefined}
          poster="/brand/ascent/poster.webp"
          muted
          playsInline
          preload="auto"
          onError={() => { window.scrollTo(0, 0); finish(); }}
        />
        <div className={`ascent-opening ${cinzel.className}`} ref={opening}>
          <p className="ascent-title">NEON</p>
          <p className="ascent-name">Needlessly Engineered Online Network</p>
          {!playing && <p className="ascent-hint">Scroll to explore <span aria-hidden="true">↓</span></p>}
        </div>
        <button type="button" className="ascent-skip" onClick={() => { window.scrollTo(0, 0); finish(); }}>Skip intro</button>
        <button type="button" className="ascent-play" disabled={!source} aria-label={!source ? "Loading intro" : playing ? "Pause intro" : "Play intro"} onClick={() => setPlaying(!playing)}>
          {!source ? "…" : playing ? "Ⅱ Pause" : "▶ Play"}
        </button>
      </div>
    </div>
  );
}
