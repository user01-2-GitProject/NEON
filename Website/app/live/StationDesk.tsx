"use client";
// What the music station is playing, for everyone on the live page, listening or
// not. It follows the same clock as the players (lib/station-clock.ts). The sound
// itself is the website's one player (lib/player-store.ts).
import { useEffect, useRef, useState } from "react";
import { clock, reportControls, STATION, stationLine, usePlayer } from "@/lib/player-store";
import type { StationNow } from "@/lib/station";
import { comingUp, cueAt, type StationCue, type StationSlot } from "@/lib/station-clock";

type OnAir = Extract<StationNow, { on: true }>;
const slotOf = (now: OnAir) => now.now as StationSlot;
const KIND: Record<StationCue["kind"], string> = { song: "Now playing", talk: "At the microphone", show: "A NEON show", live: "Live now" };
const MADE: Record<StationCue["kind"], string> = { song: "AI-made music", talk: "AI voice", show: "AI-made show", live: "Live" };

export default function StationDesk({ first, test }: { first: OnAir; test: boolean }) {
  const [now, setNow] = useState<{ answer: OnAir; ahead: number }>({ answer: first, ahead: 0 });
  // The first drawing uses the website's own time, so the browser draws the same.
  const [at, setAt] = useState(Date.parse(first.at));
  const player = usePlayer();
  const me = useRef({});
  const asking = useRef(0);

  // The page has its own controls, so the small player steps aside here.
  useEffect(() => {
    const owner = me.current;
    reportControls(owner, STATION);
    return () => reportControls(owner, null);
  }, []);

  useEffect(() => {
    let latest = now;
    const ask = async () => {
      asking.current = Date.now();
      try {
        const sent = Date.now();
        const answer = (await (await fetch("/embed/live/now", { cache: "no-store" })).json()) as StationNow;
        if (!answer.on) return;
        latest = { answer, ahead: Date.parse(answer.at) - (sent + Date.now()) / 2 };
        setNow(latest);
      } catch { /* the next tick asks again */ }
    };
    void ask();
    const timer = setInterval(() => {
      const time = Date.now() + latest.ahead;
      setAt(time);
      const over = time >= Date.parse(slotOf(latest.answer).until);
      if (!document.hidden && Date.now() - asking.current > (over ? 2000 : 60_000)) void ask();
    }, 500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const slot = slotOf(now.answer);
  const place = Math.min(slot.seconds, Math.max(0, (at - Date.parse(slot.started_at)) / 1000));
  const cue = cueAt(slot, place) ?? slot.cues[0];
  const end = Math.min(slot.cues[slot.cues.indexOf(cue) + 1]?.at ?? slot.seconds, (Date.parse(slot.until) - Date.parse(slot.started_at)) / 1000);
  const next = comingUp(slot, now.answer.next ?? null, at);
  const line = test ? stationLine() : null;
  const through = Math.min(100, Math.max(0, ((place - cue.at) / Math.max(1, end - cue.at)) * 100));

  return (
    <section className="station-desk" aria-label="What's on NEON Live">
      <div className="station-now" data-kind={cue.kind}>
        <p className="station-kind">{KIND[cue.kind]}</p>
        <h2>{cue.title}</h2>
        <p className="station-by">{[cue.by, cue.dj && cue.kind === "song" ? `Played by ${cue.dj}` : null].filter(Boolean).join(" · ") || "NEON Live"}</p>
        <div className="station-bar" aria-hidden="true"><span style={{ width: `${through}%` }} /></div>
        <p className="station-foot"><span>{clock(place - cue.at)} of {clock(end - cue.at)}</span><strong>{MADE[cue.kind]}</strong></p>
        {player.station && player.failed ? <p role="alert">We couldn&apos;t tune in. Press Tune in to try again.</p> : null}
      </div>
      <div className="station-next">
        <h3>Next on the station</h3>
        <ol>
          {next.map(({ cue: item, at: when }) => (
            <li key={when}>
              <span>{Math.max(0, Math.round((when - at) / 1000)) < 60 ? "In a moment" : `In ${Math.round((when - at) / 60_000)} min`}</span>
              <strong>{item.title}</strong>
              {item.by ? <small>{item.by}</small> : null}
            </li>
          ))}
        </ol>
      </div>
      {test ? <p className="station-test">Test copy. The tunes are stand-ins made by a small program and the voice is a stand-in too. Something &ldquo;live&rdquo; cuts in every five minutes.{line ? <b> This player is {Math.abs(line.off).toFixed(2)} seconds {line.off < 0 ? "behind" : "ahead of"} the station clock (the clock itself is good to {line.unsure.toFixed(2)}).</b> : null}</p> : null}
    </section>
  );
}
