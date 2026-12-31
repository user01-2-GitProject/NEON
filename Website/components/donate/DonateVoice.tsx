"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Oops, Player, Steps, send } from "@/components/donate/bits";
import { openMicrophone, testSound, type Microphone } from "@/components/donate/recorder";
import type { DonorState } from "@/lib/voice-donation-state";
import { ABOUT_ME, AGREEMENT, CLOSED_STATES, I_AGREE, LIMITS, STATES, agreementText, keptOutOf } from "@/lib/voice-donation-words";
import { LINE_SECONDS } from "@/lib/voice-donation-wav";

type Voice = NonNullable<DonorState["voice"]>;
type Go = (action: Record<string, unknown>) => Promise<boolean>;

function Panel({ children }: { children: ReactNode }) {
  return <section className="panel quick-show vd-panel">{children}</section>;
}

/** Everything a donor sees, from the first page to taking their voice back. */
export default function DonateVoice({ first }: { first: DonorState }) {
  const [state, setState] = useState(first);
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const top = useRef<HTMLElement>(null);
  const { voice, test } = state;
  const page = voice?.status === "recording" ? (voice.copy !== "none" ? "listen" : "record") : voice && !["turned_down", "taken_back"].includes(voice.status) ? "mine" : started ? "agree" : "start";

  const reload = useCallback(async () => {
    const res = await fetch("/api/voice-donations", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setState((await res.json()) as DonorState);
  }, []);
  const go: Go = async (body) => {
    setBusy(true);
    setError(null);
    try {
      setState(await send<DonorState>(body));
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  // A new page starts at its top, for the eye and for a screen reader.
  const seen = useRef(page);
  useEffect(() => {
    if (seen.current === page) return;
    seen.current = page;
    window.scrollTo({ top: 0 });
    top.current?.focus();
  }, [page]);

  return (
    <main className="container vd" ref={top} tabIndex={-1}>
      {test ? <p className="vd-test">Test copy. Record only a voice you&apos;re happy to test with. Taking it back deletes it here too.</p> : null}
      <Panel>
        {page === "start" ? <Start voice={voice} onStart={() => setStarted(true)} /> : null}
        {page === "agree" ? <Agree busy={busy} go={go} onBack={() => setStarted(false)} /> : null}
        {page === "record" && voice ? <Record voice={voice} test={test} busy={busy} go={go} reload={reload} /> : null}
        {page === "listen" && voice ? <Listen voice={voice} test={test} busy={busy} go={go} reload={reload} /> : null}
        {page === "mine" && voice ? <Mine voice={voice} busy={busy} go={go} /> : null}
        <Oops>{error}</Oops>
      </Panel>
    </main>
  );
}

function Start({ voice, onStart }: { voice: Voice | null; onStart: () => void }) {
  return (
    <>
      {voice?.status === "taken_back" ? <p className="vd-box" role="status"><b>Your voice is yours again.</b> No new episode will use it, and your recording and the copy are deleted.</p> : null}
      {voice?.status === "turned_down" ? <p className="vd-box" role="status"><b>We couldn&apos;t use your last recording.</b> {voice.why} We&apos;ve deleted it. You&apos;re welcome to try again.</p> : null}
      <h1>Donate your voice</h1>
      <p className="vd-lead">Somewhere on NEON, a podcast needs a host who sounds just like you.</p>
      <ol className="vd-how">
        <li><b>Read four short lines.</b> Your phone or computer is all you need.</li>
        <li><b>Hear your copy first.</b> We make a computer copy of your voice. You listen, then decide.</li>
        <li><b>Get the credit.</b> The name you choose goes on every episode that uses it.</li>
      </ol>
      <p className="vd-box"><b>Change your mind anytime.</b> One button takes your voice back, and no new episode will use it.</p>
      <div className="vd-row"><button type="button" className="vd-main" onClick={onStart}>Start</button></div>
      <p className="muted">It&apos;s a gift, so there&apos;s no pay. For adults 18 and over. It&apos;s separate from using your own voice on your own show: doing one never signs you up for the other.</p>
    </>
  );
}

function Agree({ busy, go, onBack }: { busy: boolean; go: Go; onBack: () => void }) {
  const [limits, setLimits] = useState<string[]>([]);
  const [aboutMe, setAboutMe] = useState(false);
  const [agree, setAgree] = useState(false);
  const [state, setState] = useState("");
  const [name, setName] = useState("");
  const closed = CLOSED_STATES[state];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void go({ action: "sign", wording: agreementText(limits), limits, about_me: aboutMe, agree, state, name });
  };
  return (
    <form onSubmit={submit}>
      <Steps at={1} />
      <h1>What you&apos;re saying yes to</h1>
      <p className="vd-draft">Draft wording. A lawyer hasn&apos;t checked it yet.</p>
      <div className="vd-two">
        {AGREEMENT.map((s) => (
          <div key={s.title}>
            <h2>{s.title}</h2>
            <ul>{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        ))}
      </div>
      <fieldset className="vd-field">
        <legend><h2>Keep my voice out of these, too</h2></legend>
        <div className="vd-ticks4">
          {LIMITS.map((l) => (
            <label key={l.id} className="vd-tick">
              <input type="checkbox" checked={limits.includes(l.id)} onChange={(e) => setLimits(e.target.checked ? [...limits, l.id] : limits.filter((x) => x !== l.id))} /><span>{l.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="vd-field vd-sign">
        <legend className="vd-hide">Sign</legend>
        <label className="vd-tick"><input type="checkbox" checked={aboutMe} onChange={(e) => setAboutMe(e.target.checked)} /><span>{ABOUT_ME}</span></label>
        <label className="vd-tick"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>{I_AGREE}</span></label>
        <div className="vd-two">
          <div>
            <label htmlFor="vd-state">Your state</label>
            <select id="vd-state" value={state} onChange={(e) => setState(e.target.value)} aria-describedby={closed ? "vd-closed" : undefined}>
              <option value="">Choose one</option>
              {STATES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="vd-name">Type your full name to sign</label>
            <input id="vd-name" value={name} maxLength={120} autoComplete="name" placeholder="Only NEON sees this" onChange={(e) => setName(e.target.value)} />
          </div>
        </div>
        {closed ? <p id="vd-closed" className="vd-oops" role="status">{closed}</p> : null}
      </fieldset>
      <div className="vd-row"><button type="submit" className="vd-main" disabled={busy || !aboutMe || !agree || !state || Boolean(closed) || name.trim().length < 4}>Agree and start recording</button></div>
      <p className="muted"><button type="button" className="vd-link" onClick={onBack}>No thanks, take me back</button></p>
    </form>
  );
}

const BARS = 48;

function Record({ voice, test, busy, go, reload }: { voice: Voice; test: boolean; busy: boolean; go: Go; reload: () => Promise<void> }) {
  const next = voice.lines.findIndex((l) => !l.done);
  const [redo, setRedo] = useState<number | null>(null);
  const n = redo ?? next;
  const mic = useRef<Microphone | null>(null);
  const [on, setOn] = useState(false);
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [quiet, setQuiet] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const gone = useRef(false);
  const latest = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      mic.current?.close();
      mic.current = null;
    };
  }, []);
  // The bars while recording, and how loud the room is before it.
  useEffect(() => {
    if (!on) return;
    const heard: number[] = [];
    const began = Date.now();
    const timer = setInterval(() => {
      const level = mic.current?.level() ?? 0;
      heard.push(level);
      if (recording) {
        setLevels(heard.slice(-BARS));
        if (Date.now() - began > (LINE_SECONDS.max - 0.5) * 1000) void latest.current();
      } else if (heard.length >= 10) {
        const room = heard.slice(-20).sort((a, b) => a - b);
        setQuiet(room[Math.floor(room.length / 2)] < 0.015);
      }
    }, 90);
    return () => clearInterval(timer);
  }, [on, recording]);

  async function start() {
    setError(null);
    try {
      if (!mic.current) {
        const opened = await openMicrophone();
        if (gone.current) return opened.close();
        mic.current = opened;
        setOn(true);
        return;
      }
      setLevels([]);
      mic.current.start();
      setRecording(true);
    } catch (err) {
      const name = (err as Error).name;
      setError(name === "NotFoundError" ? "We can't find a microphone on this device. Try your phone."
        : "Your browser didn't let us use the microphone. Allow it for this website, usually beside the address at the top, and press the button again.");
    }
  }
  async function keep(wav: Uint8Array, madeUp = false) {
    setSaving(true);
    setError(null);
    try {
      await send(wav, `/line?n=${n}${madeUp ? "&sound=test" : ""}`);
      setRedo(null);
    } catch (err) {
      setError((err as Error).message);
    }
    await reload();
    setSaving(false);
  }
  async function stop() {
    if (!recording) return;
    setRecording(false);
    try {
      await keep(await mic.current!.stop());
    } catch {
      setError("That recording didn't work. Try this line once more.");
    }
  }
  useEffect(() => { latest.current = stop; });
  function again() {
    void mic.current?.stop().catch(() => {});
    setRecording(false);
    setError(null);
  }

  const done = next < 0 && redo === null;
  return (
    <>
      <Steps at={2} />
      <div className="vd-linehead">
        <h1>{done ? "All four lines are in" : `Line ${n + 1} of ${voice.lines.length}`}</h1>
        {on && !done && !recording && quiet !== null ? <span className={quiet ? "vd-ok" : "vd-warn"}>{quiet ? "✓ Your room is quiet enough" : "It's a little noisy in here"}</span> : null}
      </div>
      {done ? (
        <>
          <p className="vd-lead">Next, we make a computer copy and you hear how it sounds.</p>
          <div className="vd-row"><button type="button" className="vd-main" disabled={busy} onClick={() => void go({ action: "copy" })}>Make my copy</button></div>
        </>
      ) : (
        <>
          <p className="muted">{on ? "Read it out loud, the way you'd tell a friend." : "First, switch on your microphone. Your browser will ask if that's OK."}</p>
          <blockquote className="vd-read">{voice.lines[n]?.text}</blockquote>
          {recording ? (
            <div className="vd-live">
              <span className="vd-wave" aria-hidden="true">{Array.from({ length: BARS }, (_, i) => {
                const level = levels[levels.length - BARS + i] ?? 0;
                return <i key={i} className={level ? "on" : undefined} style={{ height: `${Math.min(100, 8 + level * 520)}%` }} />;
              })}</span>
              <p role="status"><b>{Math.max(0, ...levels.slice(-12)) > 0.35 ? "A bit loud." : levels.length > 8 && Math.max(...levels.slice(-12)) < 0.012 ? "We can't hear you yet." : "We can hear you."}</b> Stay about a hand away from the microphone.</p>
            </div>
          ) : null}
          <div className="vd-row">
            {recording ? (
              <>
                <button type="button" className="danger vd-main vd-stop" onClick={() => void stop()}><i aria-hidden="true" />Stop</button>
                <button type="button" className="secondary vd-side" onClick={again}>Start this line over</button>
              </>
            ) : (
              <button type="button" className="vd-main vd-stop" disabled={saving} onClick={() => void start()}>{saving ? "Listening to it…" : on ? "Record this line" : "Switch on my microphone"}</button>
            )}
            {test && !recording ? <button type="button" className="secondary vd-side" disabled={saving} onClick={() => void keep(testSound(n), true)}>Use a test sound</button> : null}
          </div>
          <Oops>{error}</Oops>
          <ul className="vd-tips">
            <li>Tripped on a word? Start over as often as you like.</li>
            <li>Take a breath first. Slow is good.</li>
            <li>Your lines are picked fresh, so an old recording won&apos;t work.</li>
          </ul>
        </>
      )}
      {voice.lines.some((l) => l.done) && !recording ? (
        <p className="muted">Read again: {voice.lines.map((l, i) => (l.done ? <button key={i} type="button" className="vd-link" disabled={saving} onClick={() => { setRedo(i); setError(null); }}>line {i + 1}</button> : null))}</p>
      ) : null}
      <Leave busy={busy || saving} go={go} />
    </>
  );
}

function Leave({ busy, go }: { busy: boolean; go: Go }) {
  const [sure, setSure] = useState(false);
  return (
    <p className="muted">
      {sure ? <>Delete everything you read? <button type="button" className="vd-link" disabled={busy} onClick={() => void go({ action: "take_back" })}>Yes, delete it</button> <button type="button" className="vd-link" onClick={() => setSure(false)}>Keep going</button></>
        : <button type="button" className="vd-link" disabled={busy} onClick={() => setSure(true)}>Never mind, delete it all</button>}
    </p>
  );
}

function Listen({ voice, test, busy, go, reload }: { voice: Voice; test: boolean; busy: boolean; go: Go; reload: () => Promise<void> }) {
  const [credit, setCredit] = useState("");
  const [sound, setSound] = useState("");
  const [kind, setKind] = useState("");
  const [again, setAgain] = useState(false);
  const waiting = voice.copy === "waiting" || voice.copy === "off";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void reload(), 5000);
    return () => clearInterval(timer);
  }, [waiting, reload]);
  if (again) return <Record voice={{ ...voice, copy: "none" }} test={test} busy={busy} go={async (b) => { const ok = await go(b); if (ok && b.action === "copy") setAgain(false); return ok; }} reload={reload} />;
  const src = `/api/voice-donations/sound/${voice.id}?of=`;
  const noMachine = voice.copy === "off";
  const ready = voice.copy === "ready" || (test && noMachine);
  return (
    <>
      <Steps at={3} />
      <h1>{ready ? "Here's how you sound" : voice.copy === "failed" ? "That copy didn't work" : "Making your copy…"}</h1>
      <Player src={`${src}recording`} title="You" sub="The lines you just read" />
      {voice.copy === "ready" ? <Player src={`${src}copy`} title="Your NEON voice" sub="Reading something you never said" /> : null}
      {voice.copy === "waiting" ? <p role="status">One of our computers is reading a few lines in your voice. This page shows it as soon as it&apos;s done.</p> : null}
      {noMachine && test ? <p className="vd-box" role="status"><b>No voice machine is connected to this test copy,</b> so there&apos;s no computer copy to hear yet. You can still go on and see the rest.</p> : null}
      {noMachine && !test ? <p role="status">The computers that make copies are off right now. We&apos;ll make yours when one is back, so you can close this page and come back later. Your lines are kept for 7 days.</p> : null}
      {voice.copy === "failed" ? <div className="vd-row"><button type="button" className="vd-main" disabled={busy} onClick={() => void go({ action: "copy" })}>Try again</button></div> : null}
      <p className="vd-again">Not happy with it? <button type="button" className="vd-link" onClick={() => setAgain(true)}>Record again</button></p>
      {ready ? (
        <form onSubmit={(e) => { e.preventDefault(); void go({ action: "give", credit, sound, stand_in: kind }); }}>
          <label htmlFor="vd-credit">Name people will see</label>
          <input id="vd-credit" value={credit} maxLength={40} placeholder="Marge from Toledo" onChange={(e) => setCredit(e.target.value)} />
          <p className="muted">Use your first name or make one up. Leave out your full name.</p>
          <div className="vd-two">
            <div>
              <label htmlFor="vd-sound">How would you describe it?</label>
              <input id="vd-sound" value={sound} maxLength={60} placeholder="Warm and unhurried" onChange={(e) => setSound(e.target.value)} />
            </div>
            <div>
              <label htmlFor="vd-kind">List it with</label>
              <select id="vd-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">Choose one</option>
                <option value="woman">Women&apos;s voices</option>
                <option value="man">Men&apos;s voices</option>
              </select>
            </div>
          </div>
          <div className="vd-row"><button type="submit" className="vd-main" disabled={busy || credit.trim().length < 2 || !kind}>Donate my voice</button></div>
          <p className="muted">Nobody can use your voice until you press Donate and a person at NEON has listened to it.</p>
        </form>
      ) : null}
      <Leave busy={busy} go={go} />
    </>
  );
}

function Mine({ voice, busy, go }: { voice: Voice; busy: boolean; go: Go }) {
  const [sure, setSure] = useState(false);
  const [changing, setChanging] = useState(false);
  const [more, setMore] = useState<string[]>([]);
  const now = voice.uses.filter((u) => u.now).length;
  const kept = keptOutOf(voice.limits);
  const mark = voice.status === "in_use" ? "✓ In use" : voice.status === "paused" ? "Paused" : "Waiting for NEON";
  return (
    <>
      <div className="vd-linehead"><h1>Your donated voice</h1><span className={voice.status === "in_use" ? "vd-ok" : "vd-warn"}>{mark}</span></div>
      <p className="vd-lead"><b>{voice.credit}</b> {voice.status === "waiting" ? "is waiting for a person at NEON to listen. Nobody can use it yet."
        : voice.status === "paused" ? (voice.paused_by === "donor" ? "is paused. Shows that picked it use another voice until you start it again." : "is paused while NEON looks into a report.")
        : now ? `is on ${now} ${now === 1 ? "show" : "shows"}.` : "is in the library. No show has picked it yet."}</p>
      {voice.uses.length ? (
        <ul className="vd-uses">
          {voice.uses.map((u) => (
            <li key={u.show_id}>
              <div><b>{u.title}</b>{u.about ? <span>{u.about}</span> : null}<span className="vd-count">{u.episodes ? `${u.episodes} ${u.episodes === 1 ? "episode" : "episodes"}` : "No episodes yet"}{u.now ? "" : ", uses another voice now"}</span></div>
              {u.newest ? <a className="btn secondary" href={`/episodes/${u.newest}`}>Listen</a> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="muted">{kept ? `${kept}.` : "Fine with anything the rules allow."} {voice.limits.length < LIMITS.length ? <button type="button" className="vd-link" onClick={() => setChanging(!changing)}>Keep it out of more</button> : null}</p>
      {changing ? (
        <form onSubmit={(e) => { e.preventDefault(); void go({ action: "limits", limits: more }).then((ok) => { if (ok) { setChanging(false); setMore([]); } }); }}>
          <div className="vd-ticks4">
            {LIMITS.filter((l) => !voice.limits.includes(l.id)).map((l) => (
              <label key={l.id} className="vd-tick"><input type="checkbox" checked={more.includes(l.id)} onChange={(e) => setMore(e.target.checked ? [...more, l.id] : more.filter((x) => x !== l.id))} /><span>{l.label}</span></label>
            ))}
          </div>
          <div className="vd-row"><button type="submit" className="secondary" disabled={busy || !more.length}>Save</button></div>
        </form>
      ) : null}
      <div className="vd-back">
        <h2>Changed your mind?</h2>
        {sure ? (
          <>
            <p><b>Take your voice back for good?</b> We delete your recording and the copy, and that can&apos;t be undone. You can always donate again.</p>
            <div className="vd-row">
              <button type="button" className="danger vd-main" disabled={busy} onClick={() => void go({ action: "take_back" })}>Yes, delete my voice</button>
              <button type="button" className="secondary vd-side" disabled={busy} onClick={() => setSure(false)}>Keep it here</button>
            </div>
          </>
        ) : (
          <div className="vd-row">
            <button type="button" className="danger vd-main" disabled={busy} onClick={() => setSure(true)}>Take my voice back</button>
            {voice.status === "in_use" ? <button type="button" className="secondary vd-side" disabled={busy} onClick={() => void go({ action: "pause" })}>Pause it for now</button> : null}
            {voice.status === "paused" && voice.paused_by === "donor" ? <button type="button" className="secondary vd-side" disabled={busy} onClick={() => void go({ action: "resume" })}>Start it again</button> : null}
          </div>
        )}
        <p>No new episode will use it, and we delete your recording and the copy. Shows that used it switch to another voice. Episodes that aren't out yet are read in another voice first. Episodes already out stay up, without your name. If one crosses a line, report it on its page and a person will look.</p>
      </div>
    </>
  );
}
