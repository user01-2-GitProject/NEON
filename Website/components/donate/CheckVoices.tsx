"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Oops, Player, send } from "@/components/donate/bits";
import type { Report } from "@/lib/voice-donation";
import { REPORT_REASONS, TURN_DOWN_REASONS, keptOutOf } from "@/lib/voice-donation-words";

export interface ToCheck { id: string; credit: string; sound: string | null; limits: string[]; copy: boolean; words: "ok" | "unchecked" | "mismatch"; lines: string[]; signed: boolean }

/** NEON's own page: listen to each voice before anyone can use it, and look at reports. */
export default function CheckVoices({ waiting, reports, given }: { waiting: ToCheck[]; reports: Report[]; given: { id: string; credit: string; signed: string | null; email: string | null; paused: boolean }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downing, setDowning] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [ending, setEnding] = useState<string | null>(null);
  async function does(id: string, what: string, why?: string, seen?: string[]) {
    setBusy(true);
    setError(null);
    try {
      await send({ action: "check", id, does: what, reason: why, reports: seen });
      setDowning(null);
      setReason("");
      setEnding(null);
    } catch (err) {
      setError((err as Error).message);
    }
    router.refresh();
    setBusy(false);
  }
  const voices = [...new Set(reports.map((r) => r.donation_id))].map((id) => reports.filter((r) => r.donation_id === id));
  return (
    <>
      <Oops>{error}</Oops>
      {waiting.map((v) => (
        <article key={v.id} className="vd-review">
          <div>
            <h2>{v.credit}</h2>
            {v.sound ? <p>{v.sound}</p> : null}
            <Player src={`/api/voice-donations/sound/${v.id}?of=recording`} title="The recording" sub="All four lines, read live on our page" />
            {v.copy ? <Player src={`/api/voice-donations/sound/${v.id}?of=copy`} title="The copy" sub="A sample line" /> : <p className="vd-warn">No copy yet: no voice machine is connected.</p>}
            <ul className="vd-checks">
              {v.words === "ok" ? <li>✓ Read the fresh lines</li> : <li className="vd-warn">{v.words === "unchecked" ? "The words weren't checked by a computer. Follow along below." : "A computer heard other words. Listen closely, and follow along below."}</li>}
              {v.signed ? <li>✓ Said they&apos;re 18 or older, and signed</li> : <li className="vd-warn">No signature found. Don&apos;t let it in.</li>}
            </ul>
            <details open={v.words !== "ok"}><summary>What they should be reading</summary><ol>{v.lines.map((l) => <li key={l}>{l}</li>)}</ol></details>
            <p className="muted">{keptOutOf(v.limits) ?? "Fine with anything the rules allow"}</p>
          </div>
          <div className="vd-ask">
            <h2>Listen for</h2>
            <ul><li>Someone who sounds like a child</li><li>A famous voice, or an impression of one</li><li>A robot voice, or a recording played into the microphone</li><li>More than one person</li></ul>
            {downing === v.id ? (
              <>
                <label htmlFor={`why-${v.id}`}>Why? The donor sees this.</label>
                <select id={`why-${v.id}`} value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Choose one</option>{TURN_DOWN_REASONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
                <div className="vd-row"><button type="button" className="danger" disabled={busy || !reason} onClick={() => void does(v.id, "turn_down", reason)}>Turn it down and delete it</button><button type="button" className="secondary" onClick={() => setDowning(null)}>Cancel</button></div>
              </>
            ) : (
              <div className="vd-row"><button type="button" className="vd-main" disabled={busy || !v.signed} onClick={() => void does(v.id, "let_in")}>Let it in</button><button type="button" className="danger vd-side" disabled={busy} onClick={() => setDowning(v.id)}>Turn it down</button></div>
            )}
            <p className="muted">Turning it down deletes the recording and tells the donor why.</p>
          </div>
        </article>
      ))}
      {voices.length ? <h2 className="vd-reports">Reports</h2> : null}
      {voices.map((all) => (
        <article key={all[0].donation_id} className="vd-reported">
          <h3>{all[0].credit ?? "A voice that was taken back"} {all[0].status === "paused" ? <span className="vd-warn">paused</span> : null}</h3>
          <ul>
            {all.map((r) => (
              <li key={r.id}><b>{REPORT_REASONS.find((x) => x.id === r.reason)?.label ?? r.reason}</b>{r.note ? <>: &ldquo;{r.note}&rdquo;</> : null}{r.episode_id && r.episode ? <> on <a href={`/episodes/${r.episode_id}`}>{r.episode}</a></> : null}</li>
            ))}
          </ul>
          {all[0].open > all.length ? <p className="muted">{all[0].open - all.length} more come up when you&apos;ve looked at these.</p> : null}
          <div className="vd-row">
            <button type="button" className="secondary" disabled={busy} onClick={() => void does(all[0].donation_id, "fine", undefined, all.map((r) => r.id))}>{all[0].credit ? "It's fine" : "I've looked at it"}</button>
            {all[0].credit ? <button type="button" className="danger" disabled={busy} onClick={() => void does(all[0].donation_id, "stop", undefined, all.map((r) => r.id))}>Stop this voice</button> : null}
          </div>
        </article>
      ))}
      {given.length ? (
        <details className="vd-given">
          <summary>Voices in use ({given.length})</summary>
          <p className="muted">If a donor writes to NEON to take their voice back, do it here. Check the name and email first.</p>
          <ul>
            {given.map((g) => (
              <li key={g.id}><b>{g.credit}</b>{g.paused ? " (paused)" : ""}, given by {g.signed ?? "someone"}{g.email ? `, ${g.email}` : ""}{" "}
                {ending === g.id ? <><button type="button" className="danger" disabled={busy} onClick={() => void does(g.id, "end")}>Yes, delete this voice</button> <button type="button" className="vd-link" onClick={() => setEnding(null)}>Cancel</button></>
                  : <button type="button" className="vd-link" disabled={busy} onClick={() => setEnding(g.id)}>Take it back for them</button>}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
