import { useEffect, useState } from "react";
import type { Studio } from "@/lib/live-studio";
import { StudioStage, speakerIndex, type Signal } from "./StudioStage";
import { presets } from "./studio-presets";
import styles from "./live-desk-prototype.module.css";

export default function StudioDirector({
  studio,
  signal,
  toggle,
}: {
  studio: Studio;
  signal: Signal;
  toggle: () => void;
}) {
  const [scene, choose] = useState("");
  const [camera, cut] = useState("wide");
  const [smooth, setSmooth] = useState(true);
  const [third, override] = useState<boolean>();
  const [full, expand] = useState(false);
  const [rehearsal, rehearse] = useState(false);
  const [interval, pace] = useState(6);
  const [cue, setCue] = useState(0);
  const [hideBoard, hide] = useState(false);
  const available = [
    { key: "", title: "Editing setup", scene: studio },
    ...(studio.scenes ?? []).map((s, i) => ({ ...s, key: "saved" + i })),
    ...Object.entries(presets).map(([title, s]) => ({ key: "preset" + title, title, scene: s })),
  ];
  const shot = available.find((s) => s.key === scene) ?? available[0];
  const program = { ...shot.scene, library: studio.library, lowerThird: third ?? shot.scene.lowerThird };
  const hosts = program.items
    .map((item, i) => ({ item, i }))
    .filter(({ item }) => !item.hidden && item.kind === "Character");
  const simulating = rehearsal && !signal.tuned && hosts.length > 0;
  const cast = hosts[cue % Math.max(hosts.length, 1)]?.item;
  const feed =
    simulating && cast
      ? { ...signal, badge: "REHEARSAL", speaker: cast.label || cast.name, active: true }
      : signal;
  const current = speakerIndex(program, feed.speaker);
  useEffect(() => {
    if (signal.tuned) rehearse(false);
  }, [signal.tuned]);
  useEffect(() => {
    if (!simulating) return;
    const timer = setInterval(() => setCue((n) => n + 1), interval * 1000);
    return () => clearInterval(timer);
  }, [interval, simulating]);
  useEffect(() => {
    if (!full) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [full]);
  const [last, setLast] = useState(-1);
  useEffect(() => {
    if (current >= 0 && feed.active) {
      setLast(current);
      return;
    }
    const reset = setTimeout(() => setLast(-1), 2100);
    return () => clearTimeout(reset);
  }, [feed.active, current, scene]);
  const target = camera === "follow" ? (simulating ? current : last) : Number(camera);
  const host = hosts.find(({ i }) => i === target)?.item;
  const cameras = [
    { key: "wide", title: "Wide" },
    ...hosts.map(({ item, i }) => ({ key: String(i), title: item.label || item.name })),
    { key: "follow", title: "Follow speaker" },
  ];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && full) {
        e.stopPropagation();
        if (hideBoard) hide(false);
        else expand(false);
      }
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)
      )
        return;
      if (full && e.key.toLowerCase() === "h") hide((v) => !v);
      if (/^[1-9]$/.test(e.key) && cameras[Number(e.key) - 1]) cut(cameras[Number(e.key) - 1].key);
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  });
  return (
    <div className={full ? styles.theater : styles.director} data-hidden={hideBoard}>
      <div className={styles.program}>
        <StudioStage
          set={program}
          selected={-1}
          select={() => {}}
          preview
          snap={false}
          move={() => {}}
          signal={feed}
          focus={host}
          smooth={smooth}
        />
      </div>
      {hideBoard && (
        <button className={styles.reveal} onClick={() => hide(false)} aria-label="Show controls" />
      )}
      <div className={styles.board} hidden={hideBoard}>
        <div className={styles.actions}>
          <button className={styles.save} onClick={toggle}>
            {signal.tuned ? "Pause" : "Tune in"}
          </button>
          <select
            aria-label="Preview scene"
            value={scene}
            onChange={(e) => {
              choose(e.target.value);
              cut("wide");
              override(undefined);
              setLast(-1);
              setCue(0);
            }}
          >
            {available.map((s) => (
              <option key={s.key} value={s.key}>
                {s.title}
              </option>
            ))}
          </select>
          <button onClick={() => expand(!full)}>{full ? "Exit theater" : "Theater"}</button>
          {full && <button onClick={() => hide(true)}>Hide controls</button>}
          <span className={styles.readout} role="status">
            {feed.error || feed.badge}
            {feed.active && feed.speaker ? " · " + feed.speaker : ""}
          </span>
        </div>
        <div className={styles.actions}>
          {cameras.map((c, i) => (
            <button key={c.key} aria-pressed={camera === c.key} onClick={() => cut(c.key)}>
              {i < 9 ? <small>{i + 1} </small> : null}
              {c.title}
            </button>
          ))}
          <button onClick={() => setSmooth(!smooth)}>{smooth ? "Glide" : "Cut"}</button>
          <button aria-pressed={!!program.lowerThird} onClick={() => override(!program.lowerThird)}>
            Lower third
          </button>
        </div>
        {!signal.tuned && hosts.length > 0 && (
          <div className={styles.actions}>
            <button
              aria-pressed={rehearsal}
              onClick={() => {
                setCue(0);
                rehearse(!rehearsal);
                cut(rehearsal ? "wide" : "follow");
              }}
            >
              {rehearsal ? "Stop rehearsal" : "Rehearse speakers"}
            </button>
            {rehearsal && (
              <>
                <button onClick={() => setCue((n) => n + 1)}>Next speaker</button>
                <select
                  aria-label="Rehearsal pace"
                  value={interval}
                  onChange={(e) => pace(Number(e.target.value))}
                >
                  {[3, 6, 10, 20].map((n) => (
                    <option key={n} value={n}>
                      {n} seconds
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        )}
        {!full && (
          <p>
            Rehearsal is silent and stays in this preview. Use the number keys to change shots. Follow speaker
            uses live host names and returns to wide during replays.
          </p>
        )}
      </div>
    </div>
  );
}
