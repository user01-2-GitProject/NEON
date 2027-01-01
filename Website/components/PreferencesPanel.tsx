"use client";

import { useEffect, useState } from "react";
import { sendJson, wordsOf } from "@/lib/send-json";

type Preferences = { timezone: string | null; notifications: boolean };

export default function PreferencesPanel({ initial }: { initial: Preferences }) {
  const [prefs, setPrefs] = useState(initial);
  // Only the browser knows its own zone and list, so they are filled in after the page loads.
  const [zones, setZones] = useState<string[]>(initial.timezone ? [initial.timezone] : []);
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    setOwn(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setZones(Array.from(new Set([...(initial.timezone ? [initial.timezone] : []), ...Intl.supportedValuesOf("timeZone")])).sort());
  }, [initial.timezone]);

  async function save(change: Partial<Preferences>) {
    setBusy(true);
    setMessage(null);
    try {
      setPrefs(await sendJson<Preferences>("/api/me/preferences", "PATCH", change));
      setMessage({ error: false, text: "Saved." });
    } catch (e) {
      setMessage({ error: true, text: wordsOf(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h3>Notifications</h3>
      <label className="settings-check">
        <input type="checkbox" role="switch" checked={prefs.notifications} disabled={busy} onChange={(e) => save({ notifications: e.target.checked })} />
        <span>Let NEON notify my phone</span>
      </label>
      <p className="muted">For phones signed in to the NEON app. Off means we don&apos;t keep a way to reach them.</p>

      <h3 className="settings-split"><label htmlFor="time-zone">Time zone</label></h3>
      <select id="time-zone" value={prefs.timezone ?? ""} disabled={busy} onChange={(e) => save({ timezone: e.target.value || null })}>
        <option value="">Same as this device{own ? ` (${own.replaceAll("_", " ")})` : ""}</option>
        {zones.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}
      </select>
      <p className="muted">Used for the schedule of shows you make from now on. Shows you already have keep theirs.</p>
      {message ? <p className={message.error ? "error" : "muted"} role={message.error ? "alert" : "status"}>{message.text}</p> : null}
    </section>
  );
}
