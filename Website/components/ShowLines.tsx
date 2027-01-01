"use client";

// "Change anything about this show": everything NEON chose, one plain line
// each, to change, like or dislike. Every line saves by itself, and the next
// episode follows it. docs/FOUR-QUESTIONS-CONTRACT.md, section 5.
import { useEffect, useRef, useState } from "react";
import { useHearVoice } from "@/components/useHearVoice";
import { LineError, changeLines, readLines, type Feeling, type LineGroup, type ShowLine } from "@/lib/show-lines";
import type { ShowPlan } from "@/lib/show-idea";

type Change = { key: string; was?: string; value?: string; feeling?: Feeling | null };

function Thumb({ down }: { down?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" style={down ? { transform: "scaleY(-1)" } : undefined}>
      <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M3 11h4v10H3zM7 12l4-9c2 0 3 1 3 3l-1 4h6c1.5 0 2.3 1.2 2 2.5l-1.7 7c-.3 1-1 1.5-2 1.5H7" />
    </svg>
  );
}

type Hear = ReturnType<typeof useHearVoice>;

function Line({ line, error, save, voices }: { line: ShowLine; error: string | null; save: (change: Change) => void; voices: Hear }) {
  const id = `line-${line.key}`;
  const { key, value } = line;
  // Drawn again only when the saved words change, so a refused edit stays put
  // and a thumb pressed straight from the box still lands.
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (box.current && box.current.value !== value) box.current.value = value; }, [value]);
  const change = (next: string) => { if (next.trim() !== value) save({ key, was: value, value: next.trim() }); };
  return (
    <div className="show-line">
      <label htmlFor={id}>{line.label}</label>
      <div className="show-line-row">
        {line.kind === "choice" ? (
          <select id={id} value={value} onChange={(e) => change(e.target.value)}>
            {line.choices?.some((c) => c.value === value) ? null : <option value={value}>{value ? "As it is now" : "Not picked yet"}</option>}
            {line.choices?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        ) : (
          <textarea
            ref={box}
            id={id}
            rows={value.length > 70 ? 3 : 1}
            defaultValue={value}
            maxLength={line.max}
            inputMode={line.kind === "number" ? "numeric" : undefined}
            placeholder="Nothing here yet"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onBlur={(e) => change(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
          />
        )}
        {key.endsWith(".voice") && value ? (
          <button
            type="button"
            className="secondary"
            disabled={voices.sample?.state === "loading"}
            aria-label={`Hear ${line.choices?.find((c) => c.value === value)?.label ?? "this voice"}`}
            onClick={() => void voices.hear(value, line.choices?.find((c) => c.value === value)?.label.split(" · ")[0] ?? "Your host")}
          >
            {voices.buttonText(value)}
          </button>
        ) : null}
        {line.can_rate && value ? (["like", "dislike"] as const).map((f) => (
          <button
            key={f}
            type="button"
            className={line.feeling === f ? undefined : "secondary"}
            aria-pressed={line.feeling === f}
            aria-label={`${f === "like" ? "Like" : "Dislike"}: ${line.label}`}
            onClick={() => save({ key, was: value, feeling: line.feeling === f ? null : f })}
          >
            <Thumb down={f === "dislike"} />
          </button>
        )) : null}
      </div>
      {error ? <p className="error" role="alert" id={`${id}-error`}>{error}</p> : null}
      {key.endsWith(".voice") && line.choices ? (
        <details className="show-voices">
          <summary>Hear every voice</summary>
          <ul>
            {line.choices.map((c) => (
              <li key={c.value}>
                <button type="button" className="secondary" aria-label={`Play ${c.label}`} onClick={() => void voices.hear(c.value, c.label.split(" · ")[0])}>{voices.buttonText(c.value)}</button>
                <span>{c.label}</span>
                {c.value === value ? <strong>Picked</strong> : <button type="button" aria-label={`Pick ${c.label}`} onClick={() => change(c.value)}>Pick</button>}
                {voices.sample?.voice === c.value && c.value !== value && voices.sample.state === "error" ? <p className="error" role="alert">{voices.sample.message}</p> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {key.endsWith(".voice") && voices.sample?.voice === value && voices.sample.state === "error" ? <p className="error" role="alert">{voices.sample.message}</p> : null}
    </div>
  );
}

/** `showId`: a show that exists, saved line by line. `plan`: one that isn't
 * made yet (components/QuickShow.tsx), changed right here and handed to `keep`. */
export default function ShowLines({ showId, plan, keep, settled }: {
  showId?: string;
  plan?: ShowPlan;
  keep?: (plan: ShowPlan) => void;
  /** Filled in here for the button that makes an episode: takes in everything
   * typed so far, and says whether all of it was saved. */
  settled?: { current: (() => Promise<boolean>) | null };
}) {
  const [groups, setGroups] = useState<LineGroup[] | null>(null);
  const [problem, setProblem] = useState<{ key?: string; text: string } | null>(null);
  const [saved, setSaved] = useState("");
  const voices = useHearVoice();
  // One save at a time, so each one knows what the last one left behind.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const last = useRef<Change | null>(null);
  const draft = useRef(plan);
  const root = useRef<HTMLDivElement>(null);
  /** The last save never reached NEON, so what is on the page is not in the show. */
  const lost = useRef(false);

  /** True once it worked. */
  async function ask(init?: RequestInit): Promise<boolean> {
    try {
      const res = await fetch(`/api/shows/${showId}/lines`, { cache: "no-store", ...init });
      const data = (await res.json().catch(() => null)) as { groups?: LineGroup[]; error?: string; key?: string } | null;
      lost.current = !data || res.status >= 500;
      if (data?.groups) setGroups(data.groups);
      if (!res.ok || !data) {
        setSaved("");
        setProblem({ key: data?.key, text: data?.error ?? "That didn't work. Try again in a minute." });
        return false;
      }
      setProblem(null);
      if (init) setSaved("Saved. The next episode follows it.");
      return true;
    } catch {
      setSaved("");
      lost.current = true;
      setProblem({ text: "We lost the connection. Try again." });
      return false;
    }
  }
  /** The same, for a show that isn't made yet. */
  function changePlan(change?: Change): boolean {
    const now = draft.current!;
    try {
      const spec = change ? changeLines(now.spec, [change], now.kokoro, now.machines) : now.spec;
      setGroups(readLines(spec, now.kokoro, now.machines));
      setProblem(null);
      if (change) {
        draft.current = { ...now, spec };
        keep?.(draft.current);
        setSaved("Got it. Your show will follow it.");
      }
      return true;
    } catch (err) {
      if (!(err instanceof LineError)) throw err;
      if (err.code !== "value") setGroups(readLines(now.spec, now.kokoro, now.machines));
      setSaved("");
      setProblem({ key: err.key, text: err.message });
      return false;
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (draft.current) changePlan(); else queue.current = ask(); }, [showId]);

  const save = (change: Change): Promise<boolean> => {
    if (draft.current) return Promise.resolve(changePlan(change));
    setSaved("Saving…");
    // A thumb pressed straight after an edit rates the words just typed.
    const before = last.current;
    if (change.value === undefined && before?.value && before.key === change.key && before.was === change.was) change = { ...change, was: before.value };
    else last.current = change;
    const done = queue.current.then(() => ask({
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes: [change] }),
    }));
    queue.current = done;
    return done;
  };

  useEffect(() => {
    if (!settled) return;
    settled.current = async () => {
      const tick = () => new Promise((r) => setTimeout(r, 0));
      // Leaving a box saves it, and something typed in an "Add" box counts too.
      if (root.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      for (const form of root.current?.querySelectorAll("form") ?? []) {
        if ((form.elements.namedItem("new") as HTMLInputElement).value.trim()) form.requestSubmit();
      }
      await tick();
      await queue.current;
      await tick();
      // An "Add" box that still has words in it was refused.
      const wrong = root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?? [...(root.current?.querySelectorAll<HTMLInputElement>('form input[name="new"]') ?? [])].find((box) => box.value.trim());
      wrong?.focus();
      return !wrong && !lost.current;
    };
    return () => { settled.current = null; };
  }, [settled]);

  const keys = new Set(groups?.flatMap((g) => g.lines.map((l) => l.key)));
  return (
    <div className="panel show-lines" ref={root}>
      <p className="muted">{plan ? "Change any line you like, or none. Thumbs tell NEON what to do more of, and less of." : "Change any line, or tell NEON what you like and don't. Each one saves by itself."}</p>
      <p role="status" className="show-lines-status">{groups ? saved : problem ? "" : "One moment…"}</p>
      {problem && !(problem.key && keys.has(problem.key)) ? <p className="error" role="alert">{problem.text}</p> : null}
      {groups?.map((group) => (
        <section key={group.id} aria-label={group.label}>
          <h2>{group.label}</h2>
          {group.lines.map((line) => <Line key={line.key} line={line} error={problem?.key === line.key ? problem.text : null} save={save} voices={voices} />)}
          {group.add ? (
            <form
              className="show-line"
              onSubmit={(e) => {
                e.preventDefault();
                const box = e.currentTarget.elements.namedItem("new") as HTMLInputElement;
                const typed = box.value.trim();
                // A refused one stays in the box, to put right.
                if (typed) void save({ key: group.add!.key, value: typed }).then((ok) => { if (ok && box.value.trim() === typed) box.value = ""; });
              }}
            >
              <label htmlFor={`add-${group.id}`}>{group.add.label}</label>
              <div className="show-line-row">
                <input id={`add-${group.id}`} name="new" maxLength={group.add.max} />
                <button type="submit" className="secondary">Add</button>
              </div>
            </form>
          ) : null}
        </section>
      ))}
    </div>
  );
}
