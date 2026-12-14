"use client";

import { useEffect, useRef, useState } from "react";
import {
  builtins,
  choices,
  initial,
  maxBytes,
  valid,
  desks,
  lights,
  type Scene,
  type Item,
  type Kind,
  type Studio,
} from "@/lib/live-studio";
import StudioProp from "./StudioProp";
import StudioHost from "./StudioHost";
import { artworkPaths } from "./StudioArchitecture";
import StudioDirector from "./StudioDirector";
import { StudioStage, type Signal } from "./StudioStage";
import { presets, snapshot } from "./studio-presets";
import styles from "./live-desk-prototype.module.css";

const localKey = "neon.studio.v1";
const draftKey = localKey + ".draft";
const api = "/api/live/studio";
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const kinds = Object.keys(builtins) as Kind[];

async function artwork(file: File, kind: Kind) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8000000)
    throw Error("Choose a PNG, JPEG or WebP up to 8 MB.");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const factor = Math.min(1, (kind === "Backdrop" ? 1440 : 640) / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * factor));
  canvas.height = Math.max(1, Math.round(bitmap.height * factor));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/webp", 0.84);
}

export default function LiveDeskPrototype({
  signal,
  shared,
  toggle,
}: {
  toggle: () => void;
  signal: Signal;
  shared: boolean;
}) {
  const [set, update] = useState<Studio>(initial);
  const [selected, select] = useState(0);
  const [revision, version] = useState(0);
  const [message, report] = useState("Loading setup…");
  const [ready, enable] = useState(false);
  const [busy, lock] = useState(false);
  const past = useRef<Studio[]>([]);
  const future = useRef<Studio[]>([]);
  const savedSetup = useRef(initial);
  const [preview, showPreview] = useState(false);
  const [snap, setSnap] = useState(false);
  const [tab, setTab] = useState("Objects");
  const [title, setTitle] = useState("");
  const [recovery, recover] = useState<Studio | null>(null);
  const gesture = useRef<boolean | null>(null);
  const [dirty, markDirty] = useState(false);
  const objectKinds = ["Character", "Screen", "Prop"] as const;
  const scenes = set.scenes ?? [];
  const locked = busy || !ready;
  const active = set.items[selected];

  useEffect(() => {
    let disposed = false;
    async function load() {
      const result = shared ? await fetch(api, { cache: "no-store" }) : null;
      if (result && !result.ok) throw Error();
      const saved = result ? await result.json() : JSON.parse(localStorage.getItem(localKey) || "null");
      if (disposed) return;
      if (saved?.studio && !valid(saved.studio)) throw Error();
      savedSetup.current = saved?.studio ?? initial;
      update(savedSetup.current);
      version(saved?.revision ?? 0);
      if (!shared) {
        try {
          const draft = JSON.parse(localStorage.getItem(draftKey) || "null");
          if (valid(draft) && JSON.stringify(draft) !== JSON.stringify(savedSetup.current)) recover(draft);
        } catch {
          /* An invalid draft does not prevent loading a good save. */
        }
      }
      enable(true);
      report(saved?.studio ? "Saved setup loaded" : "Ready");
    }
    load().catch(() => report("Couldn’t load the setup. Refresh to retry."));
    return () => {
      disposed = true;
    };
  }, [shared]);

  useEffect(() => {
    if (!dirty) return;
    const protect = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);

  useEffect(() => {
    if (!ready || shared || recovery) return;
    if (!dirty) {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* Storage can be disabled. */
      }
      return;
    }
    const backup = () => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(set));
      } catch {
        report("Browser backup unavailable. Export your setup to keep it.");
      }
    };
    const timer = setTimeout(backup, 650);
    window.addEventListener("pagehide", backup);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", backup);
    };
  }, [ready, shared, dirty, recovery, set]);

  function display(next: Studio) {
    update(next);
    markDirty(next !== savedSetup.current);
    report(next === savedSetup.current ? "Saved setup" : "Unsaved changes");
  }
  function edit(next: Studio, record = true) {
    if (gesture.current !== null) {
      record = !gesture.current;
      gesture.current = true;
    }
    if (record) past.current = [...past.current.slice(-39), set];
    future.current = [];
    display(next);
  }
  function history(undo: boolean) {
    const from = undo ? past : future;
    const to = undo ? future : past;
    const next = from.current.pop();
    if (!next) return;
    to.current.push(set);
    select(Math.max(0, Math.min(selected, next.items.length - 1)));
    display(next);
  }
  function change(index: number, patch: Partial<Item>, record = true) {
    edit({ ...set, items: set.items.map((i, n) => (n === index ? { ...i, ...patch } : i)) }, record);
  }
  function move(index: number, x: number, y: number, record: boolean) {
    if (locked || set.items[index]?.locked) return;
    change(
      index,
      { x: clamp(Math.round(x * 10) / 10, 4, 96), y: clamp(Math.round(y * 10) / 10, 5, 95) },
      record,
    );
  }
  function add(kind: Item["kind"], name?: string, copy?: Item) {
    if (set.items.length >= 24) return report("This set already has 24 items.");
    const base = initial.items.find((i) => i.kind === kind) ?? {
      kind,
      name: "Network ID",
      x: 50,
      y: 29,
      size: 95,
    };
    const clearance = (x: number) =>
      Math.min(100, ...set.items.map((i) => Math.hypot(i.x - x, i.y - base.y)));
    const x = [26, 74, 40, 60, 16, 84, 50].sort((a, b) => clearance(b) - clearance(a))[0];
    const item = copy
      ? { ...copy, x: copy.x > 84 ? copy.x - 9 : copy.x + 9, hidden: false, locked: false }
      : { ...base, x, label: undefined, name: name ?? base.name };
    select(set.items.length);
    edit({ ...set, items: [...set.items, item] });
    setTab("Objects");
  }
  function remove() {
    if (!active || active.locked) return;
    edit({ ...set, items: set.items.filter((_, n) => n !== selected) });
    select(Math.max(0, selected - 1));
  }
  function reorder(delta: number) {
    const items = [...set.items];
    const to = selected + delta;
    if (to < 0 || to >= items.length || active.locked) return;
    items.splice(selected, 1);
    items.splice(to, 0, active);
    select(to);
    edit({ ...set, items });
  }
  function loadScene(scene: Scene) {
    edit({ ...snapshot(scene), library: set.library, scenes });
    select(0);
  }
  function storeScene() {
    const name = title.trim();
    if (!name || scenes.length >= 12 || scenes.some((s) => s.title === name))
      return report("Use a new scene name. Up to 12 scenes fit in a setup.");
    edit({ ...set, scenes: [...scenes, { title: name, scene: snapshot(set) }] });
    setTitle("");
    report("Scene captured. Save setup to keep it.");
  }
  function exportSetup() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(set)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "neon-live-studio.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importSetup(file?: File) {
    if (!file) return;
    lock(true);
    try {
      if (file.size > maxBytes) throw Error();
      const next = JSON.parse(await file.text());
      if (!valid(next)) throw Error();
      edit(next);
      select(0);
      report("Setup imported. Save to keep it or undo to return.");
    } catch {
      report("Could not open this setup. Choose a valid NEON studio JSON under 1.5 MB.");
    } finally {
      lock(false);
    }
  }
  async function save() {
    lock(true);
    try {
      if (!valid(set)) throw Error("Check the artwork and scene settings before saving.");
      const body = JSON.stringify({ revision, studio: set });
      if (new Blob([body]).size > maxBytes) throw Error("Library full. Remove unused artwork before saving.");
      if (shared) {
        const result = await fetch(api, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body,
        });
        if (result.status === 409) throw Error("Another admin saved changes. Refresh before editing again.");
        if (!result.ok) throw Error("Save failed. Check your admin session and retry.");
        version((await result.json()).revision);
      } else localStorage.setItem(localKey, body);
      recover(null);
      savedSetup.current = set;
      markDirty(false);
      report(shared ? "Shared setup saved" : "Saved in this browser");
    } catch (error) {
      report(error instanceof Error ? error.message : "Save failed");
    } finally {
      lock(false);
    }
  }
  async function importArt(form: HTMLFormElement) {
    const data = new FormData(form);
    const kind = data.get("kind") as Kind;
    const name = String(data.get("name")).trim();
    if (!name || choices(set, kind).includes(name)) return report("Choose a unique name.");
    lock(true);
    try {
      const image = await artwork(data.get("file") as File, kind);
      const next = { ...set, library: [...set.library, { kind, name, image }] };
      if (!valid(next) || new Blob([JSON.stringify(next)]).size > maxBytes - 100)
        throw Error("Library full. Try smaller artwork or remove unused images.");
      edit(next);
      form.reset();
      report(name + " added. Save setup to keep it.");
    } catch (error) {
      report(error instanceof Error ? error.message : "Import failed");
    } finally {
      lock(false);
    }
  }

  const libraryInUse = (kind: Kind, name: string) =>
    [set, ...scenes.map((s) => s.scene)].some((s) =>
      kind === "Backdrop" ? s.backdrop === name : s.items.some((i) => i.kind === kind && i.name === name),
    );
  const isFront = active?.front ?? active?.kind === "Prop";
  const memory = tab === "Library" ? Math.round((new Blob([JSON.stringify(set)]).size / maxBytes) * 100) : 0;
  return (
    <section
      className={styles.prototype}
      aria-labelledby="live-set-heading"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          showPreview(false);
          return;
        }
        if (locked || preview || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
        const command = e.ctrlKey || e.metaKey;
        if (command && e.key.toLowerCase() === "z") {
          e.preventDefault();
          history(!e.shiftKey);
        }
        if (command && e.key.toLowerCase() === "s") {
          e.preventDefault();
          void save();
        }
        if (command && e.key.toLowerCase() === "d" && active) {
          e.preventDefault();
          add(active.kind, active.name, active);
        }
        if (e.key === "Delete") remove();
      }}
    >
      <div className={styles.heading}>
        <div>
          <span className={styles.kicker}>NEON ◆ Studio 01</span>
          <h2 id="live-set-heading">The broadcast studio</h2>
        </div>
        <div className={styles.actions}>
          <button onClick={() => showPreview(!preview)}>{preview ? "Edit set" : "Clean view"}</button>
          {!preview && (
            <button className={styles.save} disabled={locked} onClick={save}>
              {busy ? "Working…" : "Save setup"}
            </button>
          )}
        </div>
      </div>
      {recovery && (
        <div className={styles.actions}>
          <span>Unsaved local draft found</span>
          <button
            onClick={() => {
              edit(recovery);
              select(0);
              recover(null);
            }}
          >
            Restore draft
          </button>
          <button onClick={() => recover(null)}>Keep current setup</button>
        </div>
      )}
      <fieldset
        className={styles.editor}
        disabled={locked}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).matches("input[type=range]")) gesture.current = false;
        }}
        onPointerUp={() => {
          gesture.current = null;
        }}
        onPointerCancel={() => {
          gesture.current = null;
        }}
        onLostPointerCapture={() => {
          gesture.current = null;
        }}
        onBlur={() => {
          gesture.current = null;
        }}
      >
        {preview ? (
          <StudioDirector studio={set} signal={signal} toggle={toggle} />
        ) : (
          <StudioStage
            set={set}
            selected={selected}
            select={select}
            preview={preview}
            snap={snap}
            move={move}
            signal={signal}
          />
        )}
        {!preview && (
          <>
            <div className={styles.toolbar}>
              <div className={styles.actions}>
                <button disabled={!past.current.length} onClick={() => history(true)}>
                  Undo
                </button>
                <button disabled={!future.current.length} onClick={() => history(false)}>
                  Redo
                </button>
                <button aria-pressed={snap} onClick={() => setSnap(!snap)}>
                  Snap {snap ? "on" : "off"}
                </button>
              </div>
              <span role="status">{message}</span>
            </div>
            <div className={styles.tabs}>
              {["Objects", "Set", "Scenes", "Library"].map((t) => (
                <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {t}
                </button>
              ))}
            </div>
            <div className={styles.panel}>
              {tab === "Objects" && (
                <>
                  <div className={styles.actions}>
                    {objectKinds.map((k) => (
                      <button key={k} disabled={set.items.length >= 24} onClick={() => add(k)}>
                        + {k}
                      </button>
                    ))}
                    <small>{set.items.length} / 24</small>
                  </div>
                  {active ? (
                    <div className={styles.split}>
                      <div className={styles.stack} aria-label="Layers">
                        {set.items.map((i, n) => (
                          <button key={n} aria-pressed={n === selected} onClick={() => select(n)}>
                            <small>{String(n + 1).padStart(2, "0")}</small>
                            <span>{i.label || i.name}</span>
                            <small>{i.hidden ? "Hidden" : i.locked ? "Locked" : i.kind}</small>
                          </button>
                        ))}
                      </div>
                      <div>
                        <div className={styles.controls}>
                          <label>
                            {active.kind}
                            <select
                              disabled={active.locked}
                              value={active.name}
                              onChange={(e) => {
                                const name = e.target.value;
                                const auto =
                                  active.kind === "Character" &&
                                  (active.label === "Nova" || active.label === "Rex" || !active.label);
                                change(selected, {
                                  name,
                                  label: auto
                                    ? name === "Anchor"
                                      ? "Nova"
                                      : name === "Guest"
                                        ? "Rex"
                                        : undefined
                                    : active.label,
                                });
                              }}
                            >
                              {choices(set, active.kind).map((n) => (
                                <option key={n}>{n}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            {active.kind === "Character" ? "Speaker name" : "Layer name"}
                            <input
                              disabled={active.locked}
                              value={active.label ?? ""}
                              placeholder={active.name}
                              maxLength={48}
                              onChange={(e) => change(selected, { label: e.target.value })}
                            />
                          </label>
                          {(["size", "angle", "x", "y"] as const).map((k, n) => (
                            <label key={k}>
                              {["Size", "Rotate", "Horizontal", "Vertical"][n]} · {active[k] ?? 0}
                              {n === 1 ? "°" : "%"}
                              <input
                                type="range"
                                min={[50, -180, 4, 5][n]}
                                max={[180, 180, 96, 95][n]}
                                value={active[k] ?? 0}
                                disabled={active.locked}
                                onChange={(e) => change(selected, { [k]: Number(e.target.value) })}
                              />
                            </label>
                          ))}
                        </div>
                        <div className={styles.actions}>
                          <button
                            aria-pressed={!!active.locked}
                            onClick={() => change(selected, { locked: !active.locked })}
                          >
                            {active.locked ? "Unlock" : "Lock"}
                          </button>
                          <button onClick={() => change(selected, { hidden: !active.hidden })}>
                            {active.hidden ? "Show" : "Hide"}
                          </button>
                          <button
                            disabled={active.locked}
                            onClick={() => change(selected, { flip: !active.flip })}
                          >
                            Flip
                          </button>
                          <button
                            disabled={active.locked}
                            onClick={() => change(selected, { front: !isFront })}
                          >
                            {isFront ? "Behind desk" : "In front of desk"}
                          </button>
                          <button disabled={active.locked || !selected} onClick={() => reorder(-1)}>
                            Back
                          </button>
                          <button
                            disabled={active.locked || selected === set.items.length - 1}
                            onClick={() => reorder(1)}
                          >
                            Forward
                          </button>
                          <button
                            disabled={set.items.length >= 24}
                            onClick={() => add(active.kind, active.name, active)}
                          >
                            Duplicate
                          </button>
                          <button disabled={active.locked} onClick={remove}>
                            Remove item
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p>Add a character, screen or prop to start dressing the set.</p>
                  )}
                  <p>
                    Drag to move or use the arrow keys. Shift moves faster. Match a character’s speaker name
                    to a live host for speaking cues.
                  </p>
                </>
              )}
              {tab === "Set" && (
                <>
                  <div className={styles.controls}>
                    <label>
                      Backdrop
                      <select
                        value={set.backdrop}
                        onChange={(e) => edit({ ...set, backdrop: e.target.value })}
                      >
                        {choices(set, "Backdrop").map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Lighting
                      <select
                        value={set.light ?? "Golden hour"}
                        onChange={(e) => edit({ ...set, light: lights[e.target.selectedIndex] })}
                      >
                        {lights.map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Desk
                      <select
                        value={set.desk ?? "Travertine"}
                        onChange={(e) => edit({ ...set, desk: desks[e.target.selectedIndex] })}
                      >
                        {desks.map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Camera · {set.zoom ?? 100}%
                      <input
                        type="range"
                        min={100}
                        max={160}
                        value={set.zoom ?? 100}
                        onChange={(e) => edit({ ...set, zoom: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      Caption
                      <input
                        placeholder={signal.badge}
                        maxLength={48}
                        value={set.caption ?? ""}
                        onChange={(e) => edit({ ...set, caption: e.target.value })}
                      />
                    </label>
                    <label>
                      Headline
                      <input
                        placeholder={signal.title || "Episode title"}
                        maxLength={80}
                        value={set.headline ?? ""}
                        onChange={(e) => edit({ ...set, headline: e.target.value })}
                      />
                    </label>
                  </div>
                  <div className={styles.actions}>
                    <button
                      aria-pressed={!!set.lowerThird}
                      onClick={() => edit({ ...set, lowerThird: !set.lowerThird })}
                    >
                      {set.lowerThird ? "Hide" : "Show"} lower third
                    </button>
                  </div>
                  <p>
                    Leave both fields blank to follow the player. The Headline screen also uses this text.
                  </p>
                </>
              )}
              {tab === "Scenes" && (
                <>
                  <h3>Studio presets</h3>
                  <div className={styles.gallery}>
                    {Object.entries(presets).map(([n, s]) => (
                      <div className={styles.sceneCard} key={n}>
                        <div aria-hidden inert>
                          <StudioStage
                            set={{ ...s, library: [] }}
                            selected={-1}
                            select={() => {}}
                            preview
                            snap={false}
                            signal={signal}
                            move={() => {}}
                          />
                        </div>
                        <button onClick={() => loadScene(s)}>{n}</button>
                      </div>
                    ))}
                  </div>
                  <h3>Your scenes · {scenes.length} / 12</h3>
                  {scenes.map((s, n) => (
                    <div key={s.title} className={styles.actions}>
                      <button onClick={() => loadScene(s.scene)}>{s.title}</button>
                      <button
                        onClick={() =>
                          edit({
                            ...set,
                            scenes: scenes.map((v, i) => (i === n ? { ...v, scene: snapshot(set) } : v)),
                          })
                        }
                      >
                        Update
                      </button>
                      <button onClick={() => edit({ ...set, scenes: scenes.filter((_, i) => n !== i) })}>
                        Remove
                      </button>
                    </div>
                  ))}
                  <div className={styles.actions}>
                    <input
                      placeholder="Scene name"
                      aria-label="Scene name"
                      maxLength={36}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                    <button onClick={storeScene}>Capture scene</button>
                  </div>
                  <p>
                    Capture a camera setup, then save the studio to keep all scenes. Opening a scene can be
                    undone.
                  </p>
                  <div className={styles.actions}>
                    <button onClick={exportSetup}>Export setup</button>
                    <label>
                      Import setup
                      <input
                        aria-label="Import setup"
                        type="file"
                        accept=".json"
                        onChange={(e) => {
                          void importSetup(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <button
                      onClick={() => {
                        edit(savedSetup.current);
                        select(0);
                      }}
                    >
                      Revert to saved
                    </button>
                  </div>
                </>
              )}
              {tab === "Library" && (
                <>
                  <h3>
                    {shared ? "Admin library" : "Local artwork library"} · {memory}% used
                  </h3>
                  <p>
                    Choose a transparent PNG or WebP for a cutout. JPEG works for backdrops and screens. Up to
                    8 MB per upload, compressed to fit a 1.5 MB setup.
                  </p>
                  <form
                    className={styles.controls}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void importArt(e.currentTarget);
                    }}
                  >
                    <label>
                      Category
                      <select name="kind">
                        {kinds.map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Name
                      <input name="name" required maxLength={48} />
                    </label>
                    <label>
                      Artwork
                      <input name="file" type="file" required accept="image/png,image/webp,image/jpeg" />
                    </label>
                    <button>Add to library</button>
                  </form>
                  {set.library.map((a) => (
                    <div key={a.kind + ":" + a.name} className={styles.actions}>
                      <img src={a.image} width="44" height="44" alt="" />
                      {a.kind} · {a.name}
                      <button
                        onClick={() =>
                          a.kind === "Backdrop" ? edit({ ...set, backdrop: a.name }) : add(a.kind, a.name)
                        }
                      >
                        Place on set
                      </button>
                      <button
                        disabled={libraryInUse(a.kind, a.name)}
                        onClick={() => edit({ ...set, library: set.library.filter((b) => b !== a) })}
                      >
                        Remove artwork
                      </button>
                    </div>
                  ))}
                  {kinds.map((kind) => (
                    <div key={kind}>
                      <h3>{kind}</h3>
                      <div className={kind === "Screen" ? styles.actions : styles.catalog}>
                        {builtins[kind].map((n) => (
                          <button
                            key={n}
                            onClick={() =>
                              kind === "Backdrop" ? edit({ ...set, backdrop: n }) : add(kind, n)
                            }
                          >
                            {kind !== "Screen" && (
                              <span aria-hidden className={styles.sample} data-sample={kind}>
                                {kind === "Backdrop" ? (
                                  <img loading="lazy" alt="" src={artworkPaths[n]} />
                                ) : kind === "Character" ? (
                                  <StudioHost name={n} speaking={false} />
                                ) : (
                                  <StudioProp name={n} />
                                )}
                              </span>
                            )}
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
            <small>
              {shared ? "Admin · Shared studio setup" : "Local preview · Saved in this browser only"}
            </small>
          </>
        )}
      </fieldset>
    </section>
  );
}
