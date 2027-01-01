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
    const seam = scenes[2].querySelector("svg")!;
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
        style.visibility = opacity ? "visible" : "hidden";
        style.transform = reduced ? "none" : `translateY(${y}%) scale(${scale})`;
      }
      pose(0, 1 - b, 1 + a * 0.95, -a * 29);
      pose(1, step(0.72), 1.22 - 0.22 * b + 0.24 * c, 12 * c);
      const push = ease((x - 1.06) / 0.4);
      const open = ease((x - 1.4) / 0.45);
      pose(2, a * (1 - open), 1.28 - 0.28 * a + 1.15 * push);
      seam.style.opacity = String(1 - ease(open * 15));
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
  const reel = (
    <g className="ascent-reel">
      <circle r="48" fill="#baa27a" stroke="#28272a" strokeWidth="3" />
      <circle r="34" fill="none" stroke="#171c23" strokeWidth="17" strokeDasharray="33 38.21" />
      <circle r="14" fill="#313039" stroke="#edd09a" strokeWidth="2" />
      <circle r="5" fill="#cfac74" />
      <path d="M0 -16V-24 M0 16V24" stroke="#433632" />
    </g>
  );
  return (
    <div className="ascent" ref={tour}>
      <div className="ascent-stage" role="region" aria-label="The Ascent, a tour of NEON headquarters">
        <div className="ascent-scene ascent-street">
          <svg viewBox="0 0 500 279" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <svg x="180" y="119" width="110" height="12" overflow="hidden">
              <g className="ascent-train">
                <path d="M0 11V3L4 1H98L107 7V11Z" fill="#242e35" stroke="#96815d" />
                <path d="M4 5H99" stroke="#ffd792" strokeWidth="3" strokeDasharray="4 2" />
                <circle cx="104" cy="8" r="2" fill="#fff7cd" />
              </g>
            </svg>
            <circle className="ascent-flash" cx="218" cy="64" r="1.6" />
          </svg>
        </div>
        <div className="ascent-scene ascent-studio"><span>
          <svg viewBox="0 0 1000 563" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <g transform="translate(63 187) matrix(.38 .13 0 .57 0 0)">{reel}</g>
            <g transform="translate(105 195) matrix(.34 .12 0 .54 0 0)">{reel}</g>
            <g transform="translate(938 187) matrix(.38 -.13 0 .57 0 0)">{reel}</g>
            <g transform="translate(898 196) matrix(.32 -.12 0 .52 0 0)">{reel}</g>
            <g transform="translate(499 355)"><path className="ascent-needle" d="M0 0V-16" /></g>
            {[195, 206, 217, 787, 798, 809].map((x, i) =>
              <circle key={x} className="ascent-flash" cx={x} cy="383" r="4" style={{ animationDelay: `-${i * 0.31}s` }} />
            )}
            <path className="ascent-disc" d="M143 340h120M731 340h120" />
          </svg>
        </span></div>
        <div className="ascent-scene ascent-doors">
          <span /><span />
          <svg viewBox="0 0 500 281" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <path className="ascent-lift" d="M250 84V211" stroke="#ffe3a4" strokeWidth="1.5" />
          </svg>
        </div>
        <div className="ascent-scene ascent-radio">
          <svg viewBox="0 0 1000 563" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <g transform="translate(101 103) matrix(.75 .26 0 1.18 0 0)">{reel}</g>
            <g transform="translate(200 152) matrix(.46 .19 0 .81 0 0)">{reel}</g>
            <g transform="translate(256 186) matrix(.27 .12 0 .60 0 0)">{reel}</g>
            <g transform="translate(472 222)"><path className="ascent-needle" d="M0 0V-35" /></g>
            <g transform="translate(576 222)"><path className="ascent-needle" style={{ animationDelay: "-.17s" }} d="M0 0V-35" /></g>
            <g transform="translate(495 355) scale(1 .16)">
              <g className="ascent-vinyl">
                <circle r="47" stroke="#57432a" strokeWidth="6" strokeDasharray="26 63 17 190" fill="none" />
                <circle r="97" stroke="#fbdca0" strokeOpacity=".6" strokeWidth="4" strokeDasharray="38 267" fill="none" />
              </g>
            </g>
            <path className="ascent-level" d="M419 277H628" stroke="#ffe09c" strokeWidth="8" strokeDasharray="2 2" />
          </svg>
        </div>
        <div className="ascent-scene ascent-roof">
          <svg viewBox="0 0 500 281" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <g transform="translate(118 43)"><path className="ascent-beam" d="M0 0L-145 -21V10Z" /></g>
            <circle className="ascent-flash" cx="118" cy="43" r="2" />
            <circle className="ascent-flash" cx="55" cy="43" r="1.5" style={{ animationDelay: "-.6s" }} />
          </svg>
        </div>
        <div className="ascent-scene ascent-tower"><span><i /><i /><b /></span></div>
        <button type="button" className="ascent-skip" onClick={() => { window.scrollTo(0, 0); finish(); }}>Skip intro</button>
        <button type="button" className="ascent-play" aria-label={playing ? "Pause intro" : "Play intro"} onClick={() => setPlaying(!playing)}>
          {playing ? "Ⅱ" : "▶"}
        </button>
      </div>
    </div>
  );
}
