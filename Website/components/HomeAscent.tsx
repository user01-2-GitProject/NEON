"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const seen = "neon:ascent-seen";

export default function HomeAscent({ enteredAtHome }: { enteredAtHome: boolean }) {
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [source, setSource] = useState("");
  const film = useRef<HTMLVideoElement>(null);
  const tour = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const replay = () => {
      setVisible(true);
      setPlaying(true);
    };
    try {
      if (enteredAtHome && !motion.matches && !location.hash && !location.search && !scrollY && !localStorage.getItem(seen)) {
        localStorage.setItem(seen, "1");
        replay();
      }
    } catch {}
    const changed = () => {
      if (motion.matches) finish();
    };
    window.addEventListener("neon:replay-ascent", replay);
    motion.addEventListener("change", changed);
    return () => {
      window.removeEventListener("neon:replay-ascent", replay);
      motion.removeEventListener("change", changed);
    };
  }, [enteredAtHome]);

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

    function sync() {
      const height = root.offsetHeight;
      const distance = height - stage.offsetHeight;
      if (scrollY >= height - 1) {
        const remaining = Math.max(0, scrollY - height);
        finish();
        window.scrollTo(0, remaining);
        return;
      }
      stage.style.clipPath = `inset(0 0 ${Math.max(0, scrollY - distance)}px)`;
      if (playing || video.seeking || !Number.isFinite(video.duration)) return;
      const time = Math.max(0, Math.min(1, scrollY / distance)) * video.duration;
      if (Math.abs(video.currentTime - time) > 1 / 60) video.currentTime = time;
    }

    function advance(now: number) {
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
    }
    sync();
    video.addEventListener("loadedmetadata", sync);
    video.addEventListener("seeked", sync);
    window.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      cancelAnimationFrame(frame);
      video.pause();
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
        <button type="button" className="ascent-skip" onClick={() => { window.scrollTo(0, 0); finish(); }}>Skip intro</button>
        <button type="button" className="ascent-play" disabled={!source} aria-label={!source ? "Loading intro" : playing ? "Pause intro" : "Play intro"} onClick={() => setPlaying(!playing)}>
          {!source ? "…" : playing ? "Ⅱ" : "▶"}
        </button>
      </div>
    </div>
  );
}
