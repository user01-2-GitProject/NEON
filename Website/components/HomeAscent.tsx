"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const seen = "neon:ascent-seen";

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export default function HomeAscent() {
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(false);
  const tour = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    try {
      if (!motion.matches && !location.hash && !location.search && !scrollY && !localStorage.getItem(seen)) {
        setVisible(true);
      }
    } catch {}
    const replay = () => setVisible(true);
    const changed = () => {
      if (motion.matches) finish();
    };
    window.addEventListener("neon:replay-ascent", replay);
    motion.addEventListener("change", changed);
    return () => {
      window.removeEventListener("neon:replay-ascent", replay);
      motion.removeEventListener("change", changed);
    };
  }, []);

  function finish() {
    setPlaying(false);
    setVisible(false);
    try { localStorage.setItem(seen, "1"); } catch {}
  }

  useLayoutEffect(() => {
    if (!visible) return;
    window.scrollTo(0, 0);
    const root = tour.current!;
    const stage = root.querySelector<HTMLElement>(".ascent-stage")!;
    const scenes = stage.querySelectorAll<HTMLElement>(".ascent-scene");
    const doors = scenes[2].querySelectorAll("span");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let progress = 0;
    let last = performance.now();

    function draw(now: number) {
      frame = 0;
      const height = root.offsetHeight;
      const distance = height - stage.offsetHeight;
      if (scrollY >= height - 1) {
        const remaining = Math.max(0, scrollY - height);
        finish();
        window.scrollTo(0, remaining);
        return;
      }
      stage.style.clipPath = 'inset(0 0 ' + Math.max(0, scrollY - distance) + 'px)';
      const goal = Math.min(5, 5 * scrollY / distance);
      progress += (goal - progress) * (1 - Math.exp(-(now - last) / 120));
      last = now;
      if (Math.abs(goal - progress) < 0.001) progress = goal;
      const x = reduced ? Math.round(goal) : progress;
      const step = (n: number) => ease((x - n - 0.15) / 0.7);
      const [a, b, c, d, e] = [0, 1, 2, 3, 4].map(step);
      function pose(index: number, opacity: number, scale: number, y = 0) {
        const style = scenes[index].style;
        style.opacity = String(opacity);
        style.transform = reduced ? "none" : `translateY(${y}%) scale(${scale})`;
      }
      pose(0, 1 - b, 1 + a * 0.95, -a * 29);
      pose(1, step(0.72), 1.22 - 0.22 * b + 0.24 * c, 12 * c);
      const push = ease((x - 1.06) / 0.4);
      const open = ease((x - 1.4) / 0.45);
      pose(2, a * (1 - open), 1.28 - 0.28 * a + 1.15 * push);
      doors[0].style.transform = `translateX(${-51 * open}%)`;
      doors[1].style.transform = `translateX(${51 * open}%)`;
      pose(3, c, 1.18 - 0.18 * c + 0.23 * d, -8 * (1 - c) + 11 * d);
      pose(4, d, 1.26 - 0.26 * d + 0.4 * e, -12 * (1 - d) + 19 * e);
      pose(5, e, 1.45 - 0.45 * e, -21 * (1 - e));
      if (progress !== goal && !reduced) schedule();
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    draw(last);
    window.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [visible]);

  useEffect(() => {
    if (!playing) return;
    const root = tour.current!;
    const start = performance.now() - scrollY / root.offsetHeight * 35000;
    let frame = requestAnimationFrame(play);
    function play(now: number) {
      const fraction = Math.min(1, (now - start) / 35000);
      window.scrollTo(0, root.offsetHeight * fraction);
      if (fraction < 1) frame = requestAnimationFrame(play);
    }
    const pause = () => setPlaying(false);
    window.addEventListener("wheel", pause);
    window.addEventListener("touchmove", pause);
    window.addEventListener("keydown", pause);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("wheel", pause);
      window.removeEventListener("touchmove", pause);
      window.removeEventListener("keydown", pause);
    };
  }, [playing]);

  if (!visible) return null;
  return (
    <div className="ascent" ref={tour}>
      <div className="ascent-stage" role="region" aria-label="The Ascent, a tour of NEON headquarters">
        <div className="ascent-scene ascent-street" />
        <div className="ascent-scene ascent-studio"><span /></div>
        <div className="ascent-scene ascent-doors"><span /><span /></div>
        <div className="ascent-scene ascent-radio" />
        <div className="ascent-scene ascent-roof" />
        <div className="ascent-scene ascent-tower"><span><i /><i /></span></div>
        <button type="button" className="ascent-skip" onClick={() => { window.scrollTo(0, 0); finish(); }}>Skip intro</button>
        <button type="button" className="ascent-play" aria-label={playing ? "Pause intro" : "Play intro"} onClick={() => setPlaying(!playing)}>
          {playing ? "Ⅱ" : "▶"}
        </button>
      </div>
    </div>
  );
}
