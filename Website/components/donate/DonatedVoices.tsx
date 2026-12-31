"use client";
import { useState } from "react";
import { Oops, Play, Wave, send } from "@/components/donate/bits";
import ReportVoice from "@/components/donate/ReportVoice";
import type { LibraryVoice } from "@/lib/voice-donation";
import { keptOutOf } from "@/lib/voice-donation-words";

export interface MyShow { id: string; title: string; hosts: string[] }

/** The voices members gave, to pick for a host. */
export default function DonatedVoices({ voices, shows, test }: { voices: LibraryVoice[]; shows: MyShow[]; test: boolean }) {
  const [picking, setPicking] = useState<string | null>(null);
  return (
    <>
      {voices.length ? null : <p>No voices here yet. Yours could be the first.</p>}
      <ul className="vd-cards">
        {voices.map((v) => (
          <li key={v.id}>
            <div className="vd-cardtop"><Play src={`/api/voice-donations/sound/${v.id}?of=copy`} label={v.credit} /><div><b>{v.credit}</b><span>{v.sound ?? "A NEON member"}</span></div></div>
            <Wave of={v.id} />
            <p>{keptOutOf(v.limits) ?? "Fine with anything the rules allow"}</p>
            {picking === v.id ? <Pick voice={v} shows={shows} onClose={() => setPicking(null)} /> : (
              <div className="vd-row"><button type="button" onClick={() => setPicking(v.id)}>Use this voice</button><ReportVoice id={v.id} label="Report" link /></div>
            )}
          </li>
        ))}
      </ul>
      {test && voices.length ? <p className="muted">On this test copy there&apos;s nothing to play until a voice machine is connected.</p> : null}
    </>
  );
}

function Pick({ voice, shows, onClose }: { voice: LibraryVoice; shows: MyShow[]; onClose: () => void }) {
  const [show, setShow] = useState(shows[0]?.id ?? "");
  const [host, setHost] = useState(0);
  const [state, setState] = useState<"" | "saving" | "done">("");
  const [error, setError] = useState<string | null>(null);
  const picked = shows.find((s) => s.id === show);
  if (!picked) return <p>You need a show first. <a href="/shows/new">Make one</a>, then come back.</p>;
  const who = picked.hosts[host] ?? "Your host";
  if (state === "done") return <p className="vd-ok" role="status">✓ {who} on {picked.title} has this voice from the next episode on.</p>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setState("saving");
        setError(null);
        send({ action: "use", id: voice.id, show, host }).then(() => setState("done"), (err: Error) => { setError(err.message); setState(""); });
      }}
    >
      <label htmlFor={`show-${voice.id}`}>Which show?</label>
      <select id={`show-${voice.id}`} value={show} onChange={(e) => { setShow(e.target.value); setHost(0); }}>{shows.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
      {picked.hosts.length > 1 ? (
        <>
          <label htmlFor={`host-${voice.id}`}>Which host?</label>
          <select id={`host-${voice.id}`} value={host} onChange={(e) => setHost(Number(e.target.value))}>{picked.hosts.map((h, i) => <option key={i} value={i}>{h}</option>)}</select>
        </>
      ) : null}
      <Oops>{error}</Oops>
      <div className="vd-row"><button type="submit" disabled={state === "saving"}>Give {who} this voice</button><button type="button" className="secondary" onClick={onClose}>Cancel</button></div>
    </form>
  );
}
