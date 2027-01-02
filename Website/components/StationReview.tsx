"use client";
// The station's desk (app/station). Everything a bot hands in is shown as plain
// text: nothing it wrote is ever run or drawn as a page.
import { useMemo, useState, useSyncExternalStore } from "react";
import type { Desk, StationItem } from "@/lib/station-desk";
import type { Play } from "@/lib/station-hand-in";

type View = Desk & { bots: { id: string; name: string; enabled: boolean }[] };
type Answer = { desk?: View; key?: string; done?: { added: number; same: number; words: number }; error?: string; problems?: string[] };
type Show = "waiting" | "approved" | "turned_down";

const TABS: [Show, string][] = [["waiting", "To review"], ["approved", "Thumbs up"], ["turned_down", "Thumbs down"]];
const stepWords = (p: Play) => ("song" in p ? p.song : "effect" in p ? `sound: ${p.effect}` : "talk" in p ? `${p.talk} talks` : `show: ${p.show}`);
const about = (i: StationItem) => (i.kind === "line" ? `"${i.body.text}"` : i.kind === "dj" ? "The DJ" : `The play order "${i.name}"`);

/** The notes as text to paste into Hermes, sorted by DJ so each goes to its own bot. */
export function notesText(items: StationItem[]): string {
  const judged = items.filter((i) => i.state === "approved" || i.state === "turned_down");
  if (!judged.length) return "";
  const names = [...new Set(judged.map((i) => (i.kind === "order" ? "Hermes" : i.name)))];
  return ["Notes from Jimmy. Give each DJ's notes to that DJ's bot only, and have it save the lesson.", ...names.map((name) => [
    `\n${name}`,
    ...judged.filter((i) => (i.kind === "order" ? "Hermes" : i.name) === name).map((i) => `- Thumbs ${i.state === "approved" ? "up" : "down"}${i.word ? `, "${i.word}"` : ""}: ${about(i)}${i.reason ? ` Why: ${i.reason}` : ""}`),
  ].join("\n"))].join("\n");
}

export default function StationReview({ first }: { first: View }) {
  const [desk, setDesk] = useState(first);
  const [show, setShow] = useState<Show>("waiting");
  // Just judged: it stays in place, so a word can be added before it moves away.
  const [fresh, setFresh] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string[]>([]);
  const [said, setSaid] = useState("");
  const [paste, setPaste] = useState("");
  const [word, setWord] = useState({ word: "", means: "" });
  const [key, setKey] = useState<string | null>(null);

  async function send(body: Record<string, unknown>): Promise<Answer | null> {
    setBusy(true);
    setError([]);
    setSaid("");
    try {
      const res = await fetch("/api/station", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const answer = (await res.json().catch(() => ({}))) as Answer;
      if (!res.ok) { setError([answer.error ?? "That didn't work. Try again.", ...(answer.problems ?? [])]); return null; }
      if (answer.desk) setDesk(answer.desk);
      return answer;
    } catch {
      setError(["The website didn't answer. Check your connection and try again."]);
      return null;
    } finally {
      setBusy(false);
    }
  }
  const judge = async (i: StationItem, up: boolean, tag = i.word ?? "", reason = i.reason ?? "") => {
    if (await send({ do: "judge", id: i.id, up, word: tag, reason })) setFresh((f) => [...f.filter((id) => id !== i.id), i.id]);
  };
  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setSaid(`${what} copied.`); } catch { setError(["Your browser didn't allow the copy. Select the text and copy it by hand."]); }
  };

  const seen = desk.items.filter((i) => i.state === show || (show === "waiting" && fresh.includes(i.id)));
  const groups = useMemo(() => {
    const names = [...new Set(seen.filter((i) => i.kind !== "order").map((i) => i.name.toLowerCase()))];
    return names.map((n) => seen.filter((i) => i.kind !== "order" && i.name.toLowerCase() === n).sort((a, b) => Number(b.kind === "dj") - Number(a.kind === "dj")));
  }, [seen]);
  const count = (s: Show) => desk.items.filter((i) => i.state === s).length;
  const notes = notesText(desk.items);
  // This copy's own address, known once the page is open in a browser.
  const site = useSyncExternalStore(() => () => {}, () => window.location.origin, () => "https://this-website");
  const plugIn = `hermes mcp add neon-station --url ${site}/api/machine/station/mcp`;
  const bot = desk.bots.find((b) => b.enabled);
  const verdict = (i: StationItem) => <Verdict key={`${i.id}${i.state}${i.word}`} item={i} words={desk.words.map((w) => w.word)} busy={busy} judge={judge} />;

  return (
    <>
      <div className="sd-says" role="status">{said}</div>
      {error.length ? <div className="sd-error" role="alert"><strong>{error[0]}</strong>{error.length > 1 ? <ul>{error.slice(1).map((e, k) => <li key={k}>{e}</li>)}</ul> : null}</div> : null}

      <nav className="sd-tabs" aria-label="Which ones to show">
        {TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={show === id} onClick={() => { setShow(id); setFresh([]); }}>{label} <b>{count(id)}</b></button>)}
      </nav>

      {!seen.length ? <p className="sd-empty">{show === "waiting" ? "Nothing is waiting. Paste what a bot made below, and it shows up here." : "Nothing here yet."}</p> : null}
      {seen.filter((i) => i.kind === "order").map((i) => i.kind !== "order" ? null : (
        <article className="sd-card" key={i.id}>
          <p className="sd-kind">Play order{i.state === "approved" ? " · on the station now" : ""}</p>
          <h2>{i.name}</h2>
          <ol className="sd-order">{i.body.play.map((p, k) => <li key={k}>{stepWords(p)}</li>)}</ol>
          <Flags item={i} />
          {verdict(i)}
        </article>
      ))}
      {groups.map((group) => (
        <article className="sd-card" key={group[0].name.toLowerCase()}>
          <p className="sd-kind">DJ</p>
          <h2>{group[0].name}</h2>
          {group.map((i) => i.kind === "dj" ? (
            <div className="sd-dj" key={i.id}>
              <p>{i.body.personality}</p>
              <dl>
                <dt>Music</dt><dd>{i.body.music}</dd>
                <dt>Voice</dt><dd>{i.body.voice || "Not picked yet"}</dd>
                <dt>Hours</dt><dd>{i.body.hours.length ? `${i.body.hours.join(", ")} Eastern` : "Not set yet"}</dd>
              </dl>
              {verdict(i)}
            </div>
          ) : i.kind === "line" ? (
            <div className="sd-line" key={i.id}>
              <blockquote>{i.body.text}</blockquote>
              {i.body.song || i.body.effect ? <p className="sd-with">{[i.body.song && `For the song ${i.body.song}`, i.body.effect && `With the sound ${i.body.effect}`].filter(Boolean).join(" · ")}</p> : null}
              {i.state === "approved" && i.body.seconds ? <audio controls preload="none" src={`/embed/live/audio/break-${i.id}.mp3`} aria-label={`${i.name} says it`} /> : null}
              <Flags item={i} />
              {verdict(i)}
            </div>
          ) : null)}
        </article>
      ))}

      <section className="sd-card" aria-labelledby="sd-paste">
        <h2 id="sd-paste">Hand something in</h2>
        <p>Paste what a bot made. It checks the format and tells you what to send back if something is off.</p>
        <textarea aria-labelledby="sd-paste" rows={7} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'{ "kind": "dj", "name": "..." }'} />
        <button type="button" className="btn" disabled={busy || !paste.trim()} onClick={async () => {
          const answer = await send({ do: "hand-in", text: paste });
          if (!answer?.done) return;
          const { added, same, words } = answer.done;
          setPaste("");
          setShow("waiting");
          setSaid([added ? `${added} new to review.` : "Nothing new.", same ? `${same} were already here.` : "", words ? `${words} words saved.` : ""].filter(Boolean).join(" "));
        }}>Hand it in</button>
      </section>

      <section className="sd-card" aria-labelledby="sd-notes">
        <h2 id="sd-notes">Notes for your bots</h2>
        <p>Your thumbs, words and reasons, sorted by DJ. Paste them into Hermes so each bot learns from its own.</p>
        {notes ? <><pre tabIndex={0}>{notes}</pre><button type="button" className="btn" onClick={() => copy(notes, "Notes")}>Copy the notes</button></> : <p className="sd-with">They show up here after your first thumb.</p>}
      </section>

      <section className="sd-card" aria-labelledby="sd-words">
        <h2 id="sd-words">Our words</h2>
        <p>The words you and Hermes use for what works and what doesn&apos;t. Each one becomes a button beside every thumb.</p>
        {desk.words.length ? <dl className="sd-words">{desk.words.map((w) => <div key={w.word}><dt>{w.word}</dt><dd>{w.means || "No meaning written yet"}</dd></div>)}</dl> : null}
        <div className="sd-row">
          <input aria-label="Word" placeholder="Word" maxLength={40} value={word.word} onChange={(e) => setWord({ ...word, word: e.target.value })} />
          <input aria-label="What it means" placeholder="What it means" maxLength={300} value={word.means} onChange={(e) => setWord({ ...word, means: e.target.value })} />
          <button type="button" className="btn" disabled={busy || !word.word.trim()} onClick={async () => { if (await send({ do: "word", ...word })) setWord({ word: "", means: "" }); }}>Save the word</button>
        </div>
      </section>

      <section className="sd-card" aria-labelledby="sd-bot">
        <h2 id="sd-bot">Plug in Hermes</h2>
        <p>{bot ? "Hermes has a key. Your DJs can see what's on, hand in breaks and play orders, and read your notes. They can never approve." : "A key lets your DJs see what's on, hand in breaks and play orders, and read your notes by themselves. They can never approve."}</p>
        {key ? (
          <div className="sd-key">
            <p><strong>Copy this now. It won&apos;t be shown again.</strong> Put it in Hermes&apos;s own settings, never in a chat.</p>
            <input readOnly aria-label="Key for Hermes" value={key} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn" onClick={() => copy(key, "Key")}>Copy the key</button>
          </div>
        ) : null}
        <ol className="sd-steps">
          <li>Make a key below and copy it.</li>
          <li>On the computer where Hermes runs, type this in a terminal. Say yes when it asks about a key, and paste it there.<pre tabIndex={0}>{plugIn}</pre></li>
          <li>Check it: <code>hermes mcp test neon-station</code>. It should list five tools.</li>
          <li>If each DJ is a Hermes profile of its own, do step 2 once for each, starting with <code>hermes -p the-profile mcp add</code>. They can share the key. A new DJ later is the same step again.</li>
        </ol>
        <div className="sd-row">
          <button type="button" className="btn secondary" disabled={busy} onClick={async () => { const a = await send({ do: "bot-key" }); if (a?.key) setKey(a.key); }}>{bot ? "Make a new key and end the old one" : "Make a key"}</button>
          {bot ? <button type="button" className="btn secondary" disabled={busy} onClick={async () => { if (await send({ do: "bot-off" })) setKey(null); }}>Switch the key off</button> : null}
        </div>
      </section>
    </>
  );
}

function Flags({ item }: { item: StationItem }) {
  return item.flags.length ? <p className="sd-flags"><b>Worth a look:</b> {item.flags.join(" ")}</p> : null;
}

/** A thumb saves at once. The words and the reason can follow, or not. */
function Verdict({ item, words, busy, judge }: { item: StationItem; words: string[]; busy: boolean; judge: (i: StationItem, up: boolean, word?: string, reason?: string) => Promise<void> }) {
  const [reason, setReason] = useState(item.reason ?? "");
  const up = item.state === "approved";
  const judged = up || item.state === "turned_down";
  return (
    <div className="sd-verdict">
      <div className="sd-row">
        <button type="button" className="sd-thumb" data-on={judged && up} aria-pressed={judged && up} disabled={busy} onClick={() => judge(item, true)}><Thumb /> Thumbs up</button>
        <button type="button" className="sd-thumb is-down" data-on={judged && !up} aria-pressed={judged && !up} disabled={busy} onClick={() => judge(item, false)}><Thumb /> Thumbs down</button>
        {item.kind === "line" ? <Hear text={item.body.text} /> : null}
      </div>
      {judged ? (
        <div className="sd-why">
          {words.length ? <div className="sd-row" role="group" aria-label="Which word fits?">{words.map((w) => <button key={w} type="button" className="sd-word" aria-pressed={item.word === w} disabled={busy} onClick={() => judge(item, up, item.word === w ? "" : w, reason)}>{w}</button>)}</div> : null}
          <div className="sd-row">
            <input aria-label="Why?" placeholder={up ? "Why does it work?" : "What's off?"} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void judge(item, up, item.word ?? "", reason); }} />
            <button type="button" className="btn secondary" disabled={busy || reason.trim() === (item.reason ?? "")} onClick={() => judge(item, up, item.word ?? "", reason)}>Save why</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const Thumb = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M2 10h4v11H2zM8 21h9.5l3.5-8V9h-7l1-6h-2L8 10z" /></svg>;

/** Read out by this device's own voice, until the DJ has one. */
function Hear({ text }: { text: string }) {
  return <button type="button" className="sd-hear" onClick={() => {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }}>Hear it <small>stand-in voice</small></button>;
}
