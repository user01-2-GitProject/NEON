import { useEffect, useRef, useState } from "react";
import type { Item, Studio } from "@/lib/live-studio";
import { Console, artworkPaths } from "./StudioArchitecture";
import StudioHost from "./StudioHost";
import StudioProp from "./StudioProp";
import styles from "./live-desk-prototype.module.css";

export function speakerIndex(studio: Studio, speaker?: string) {
  if (!speaker) return -1;
  return studio.items.findIndex(
    (i) =>
      i.kind === "Character" &&
      !i.hidden &&
      (i.label || i.name).trim().toLowerCase() === speaker.trim().toLowerCase(),
  );
}

export type Signal = {
  badge: string;
  title?: string;
  speaker?: string;
  art?: string;
  active: boolean;
  tuned?: boolean;
  error?: string | null;
};
function Timepiece() {
  const [now, time] = useState("");
  useEffect(() => {
    const tick = () =>
      time(
        new Date().toLocaleTimeString("en-US", {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return <>{now}</>;
}
function Monitor({ name, signal, headline }: { name: string; signal: Signal; headline?: string }) {
  return (
    <span className={styles.monitor} data-signal={signal.active}>
      {name === "Studio clock" ? (
        <Timepiece />
      ) : name === "On air" ? (
        <strong data-air={signal.active && signal.badge === "ON AIR"}>{signal.badge}</strong>
      ) : name === "Episode" ? (
        <span className={styles.story}>{signal.title || "NEON Replay"}</span>
      ) : name === "Headline" ? (
        <span className={styles.story}>{headline || "News from the desks"}</span>
      ) : name === "Sound bars" ? (
        <span className={styles.bars}>
          {Array.from({ length: 22 }, (_, i) => (
            <i
              key={i}
              style={{ animationDelay: -i * 0.173 + "s", height: 22 + Math.abs(60 * Math.sin(i * 11)) + "%" }}
            />
          ))}
        </span>
      ) : name === "Cover art" && signal.art ? (
        <img alt="" src={signal.art} />
      ) : (
        <>
          <img alt="" src="/brand/neon-logo-orbit-still.png" />
          <b>NEON</b>
        </>
      )}
    </span>
  );
}

export function StudioStage({
  set,
  selected,
  select,
  preview,
  snap,
  move,
  signal,
  focus,
  smooth,
}: {
  focus?: Item;
  smooth?: boolean;
  set: Studio;
  selected: number;
  select: (n: number) => void;
  preview: boolean;
  snap: boolean;
  move: (index: number, x: number, y: number, record: boolean) => void;
  signal: Signal;
}) {
  const room = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    index: number;
    x: number;
    y: number;
    item: Item;
    started: boolean;
  } | null>(null);
  const [guides, guide] = useState(false);
  const picture = (kind: string, name: string) =>
    set.library.find((a) => a.kind === kind && a.name === name)?.image;
  const background = picture("Backdrop", set.backdrop) ?? artworkPaths[set.backdrop];
  const speakingIndex = signal.active ? speakerIndex(set, signal.speaker) : -1;
  const scale = focus ? Math.min(2.5, Math.max(1.3, 223 / focus.size)) : (set.zoom ?? 100) / 100;
  // Clamp the camera to keep every edge inside the scenic plate.
  const pan = (center: number) =>
    Math.max(-(scale - 1) * 50, Math.min((scale - 1) * 50, (50 - center) * scale));
  const x = focus ? pan(focus.x + (focus.x < 45 ? -4 : focus.x > 55 ? 4 : 0)) : 0;
  const y = focus ? pan(focus.y - 4) : 0;
  return (
    <div className={styles.viewport} data-light={set.light ?? "Golden hour"} data-preview={preview}>
      <div
        className={styles.room}
        ref={room}
        data-smooth={smooth}
        style={{ transform: "translate(" + x + "%," + y + "%) scale(" + scale + ")" }}
      >
        <div
          className={styles.backWall}
          data-tile={set.backdrop === "Monogram"}
          style={{ backgroundImage: 'url("' + background + '")' }}
        />
        <div className={styles.desk}>
          <Console desk={set.desk} />
        </div>
        {set.items.map((item, index) => {
          if (item.hidden) return null;
          const image = picture(item.kind, item.name);
          const isFront = item.front ?? item.kind === "Prop";
          const picked = !preview && selected === index;
          return (
            <button
              type="button"
              key={index}
              className={styles.object}
              data-kind={item.kind}
              aria-label={item.name + " " + (index + 1)}
              aria-pressed={picked}
              data-locked={item.locked}
              disabled={preview}
              aria-hidden={preview}
              style={{
                left: item.x + "%",
                top: item.y + "%",
                zIndex: (isFront ? 40 : 2) + index,
                transform:
                  "translate(-50%,-50%) rotate(" + (item.angle ?? 0) + "deg) scale(" + item.size / 100 + ")",
              }}
              onClick={() => select(index)}
              onKeyDown={(e) => {
                if (item.locked || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key))
                  return;
                e.preventDefault();
                select(index);
                const step = e.shiftKey ? 5 : 1;
                move(
                  index,
                  item.x + (e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0),
                  item.y + (e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0),
                  !e.repeat,
                );
              }}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0 || preview || e.currentTarget.matches(":disabled")) return;
                select(index);
                if (item.locked) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { id: e.pointerId, index, x: e.clientX, y: e.clientY, item, started: false };
              }}
              onLostPointerCapture={() => {
                drag.current = null;
                guide(false);
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.id !== e.pointerId || d.index !== index) return;
                const rect = room.current!.getBoundingClientRect();
                const dx = e.clientX - d.x,
                  dy = e.clientY - d.y;
                if (!d.started && Math.hypot(dx, dy) < 2) return;
                const quantize = (n: number) => (snap && !e.altKey ? Math.round(n / 5) * 5 : n);
                move(
                  index,
                  quantize(d.item.x + (dx * 100) / rect.width),
                  quantize(d.item.y + (dy * 100) / rect.height),
                  !d.started,
                );
                d.started = true;
                guide(snap);
              }}
            >
              <span className={styles.cutout} style={{ transform: item.flip ? "scaleX(-1)" : undefined }}>
                {image ? (
                  <img draggable={false} alt="" src={image} />
                ) : item.kind === "Screen" ? (
                  <Monitor name={item.name} signal={signal} headline={set.headline} />
                ) : item.kind === "Character" ? (
                  <StudioHost name={item.name} speaking={speakingIndex === index} />
                ) : (
                  <StudioProp name={item.name} />
                )}
              </span>
            </button>
          );
        })}
        {guides && <div className={styles.guides} />}
      </div>
      {set.lowerThird && (
        <div className={styles.lower}>
          <strong>{set.caption || signal.speaker || signal.badge}</strong>
          <span>{set.headline || signal.title || "Needlessly Engineered Online Network"}</span>
        </div>
      )}
    </div>
  );
}
