"use client";

// The simple new-show card: every box on one page, grouped into rows
// ("The show", "The hosts", "The sound", "The rules", "When"), each empty box
// showing a ghosted example. Only the name is required. The guided wizard is
// one link away for people who want to be walked through it.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { HOST_PRESETS } from "@/lib/voices";
import { readJson } from "@/components/generation-client";
import { SHOWS_STAY } from "@/lib/contact";
import {
  CARD_DAYS,
  CARD_TIMES,
  CARD_GENRES,
  CARD_GROUPS,
  CARD_LENGTHS,
  CARD_NAME_EXAMPLES,
  EMPTY_SHOW_CARD,
  SHOW_TYPES,
  SHOW_TYPE_OTHER,
  cardMinutes,
  cleanShowCard,
  showCardProblems,
  showCardSpec,
  type CardPill,
  type ShowCardDraft,
} from "@/lib/show-card";
import { WORDS_PER_MINUTE, targetWords } from "@/lib/script-length";

const DRAFT_KEY = "neon.showcard.draft.v1";

export default function ShowCard() {
  const router = useRouter();
  const [draft, setDraft] = useState<ShowCardDraft>(EMPTY_SHOW_CARD);
  const [loaded, setLoaded] = useState(false);
  const [makeFirst, setMakeFirst] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [askGuided, setAskGuided] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  // The picked cover file lives in memory only, and is sent right after Create.
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [episodeFile, setEpisodeFile] = useState<File | null>(null);
  const [episodePreview, setEpisodePreview] = useState<string | null>(null);
  const [episodeDragging, setEpisodeDragging] = useState(false);
  const episodeRef = useRef<HTMLInputElement>(null);
  function pickEpisodeCover(f: File | undefined) {
    if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type)) {
      setCoverError("That isn't a JPG or PNG picture. Try another one.");
      return;
    }
    setCoverError(null);
    setEpisodeFile(f);
  }
  useEffect(() => {
    if (!episodeFile) { setEpisodePreview(null); return; }
    const url = URL.createObjectURL(episodeFile);
    setEpisodePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [episodeFile]);
  function pickCover(f: File | undefined) {
    if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type)) {
      setCoverError("That isn't a JPG or PNG picture. Try another one.");
      return;
    }
    setCoverError(null);
    setCoverFile(f);
    set({ cover: "upload" });
  }
  useEffect(() => {
    if (!coverFile) { setCoverPreview(null); return; }
    const url = URL.createObjectURL(coverFile);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  // Keep the card through a closed tab.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = cleanShowCard(JSON.parse(saved));
        setDraft(parsed);
        // Show the popup unless they already started filling in the card.
        if (!parsed.title) setAskGuided(true);
      } else {
        setAskGuided(true);
      }
    } catch {
      setAskGuided(true);
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch {}
  }, [draft, loaded]);

  const set = (patch: Partial<ShowCardDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const setText = (id: string, v: string) => setDraft((d) => ({ ...d, text: { ...d.text, [id]: v } }));
  const setPick = (id: string, v: string) =>
    setDraft((d) => {
      const picks = { ...d.picks };
      if (v) picks[id] = v;
      else delete picks[id];
      return { ...d, picks };
    });
  const setHost = (i: 0 | 1, patch: Partial<ShowCardDraft["hosts"][0]>) =>
    setDraft((d) => {
      const hosts = [...d.hosts] as ShowCardDraft["hosts"];
      hosts[i] = { ...hosts[i], ...patch };
      return { ...d, hosts };
    });

  const problems = showCardProblems(draft);
  const twoHosts = Boolean(draft.hosts[1].name.trim());

  async function create() {
    setTried(true);
    if (problems.length) return;
    setBusy(true);
    setError(null);
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
      const res = await fetch("/api/shows/spec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec: showCardSpec(draft, timezone) }),
      });
      setProgress("Making your show…");
      const data = await readJson<{ show: { id: string } }>(res, "create-show-card");
      try { localStorage.removeItem(DRAFT_KEY); } catch {}
      const q = new URLSearchParams();
      for (const [kind, file] of [["show", draft.cover === "upload" ? coverFile : null], ["episode", episodeFile]] as const) {
        if (!file) continue;
        setProgress(`Saving your ${kind} cover…`);
        const body = new FormData();
        body.append("file", file);
        const url = `/api/shows/${data.show.id}/artwork${kind === "episode" ? "?episode=1" : ""}`;
        const upload = await fetch(url, { method: "POST", body }).catch(() => null);
        if (!upload?.ok) q.set(`${kind}CoverFailed`, "1");
      }

      // The show exists now, so a failed first-episode start still goes to
      // the show page (its Generate button can try again) instead of
      // leaving Create pressable and making a duplicate.
      let runId: string | undefined;
      if (makeFirst) {
        setProgress("Starting the first episode…");
        try {
          const r = await fetch(`/api/shows/${data.show.id}/generate`, { method: "POST" });
          ({ runId } = await readJson<{ runId: string }>(r, "show-card-start-generation"));
        } catch {
          runId = undefined;
        }
      }
      if (runId) q.set("runId", runId);
      router.push(`/shows/${data.show.id}${q.size ? `?${q}` : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
      setProgress(null);
    }
  }

  if (!loaded) return <p className="muted">Loading…</p>;

  const voiceSelect = (i: 0 | 1, id: string) => (
    <select id={id} value={draft.hosts[i].voice} onChange={(e) => setHost(i, { voice: e.target.value })}>
      {HOST_PRESETS.map((p) => (
        <option key={p.id} value={p.id}>{p.label}</option>
      ))}
    </select>
  );

  const toggleGenre = (id: string) =>
    // One genre per show: tapping a pill picks it, tapping it again clears it.
    set({ genres: draft.genres.includes(id) ? [] : [id] });
  const showBoxes = CARD_GROUPS[0].boxes.filter((b) => b.id !== "about");
  const about = CARD_GROUPS[0].boxes.find((b) => b.id === "about")!;

  return (
    <section className="show-detail show-card-page" aria-label="Make a show">
      {askGuided && (
        <div className="show-card-popup-backdrop">
          <div className="show-card-popup" role="dialog" aria-modal="true" aria-labelledby="sc-popup-title">
            <video
              className="show-card-popup-video"
              src="/brand/show-card-popup.mp4"
              muted
              loop
              playsInline
              aria-hidden="true"
              ref={(v) => {
                // Played slowed down (baked into the file). Skip motion for
                // people who ask their device for less of it.
                if (v && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) v.play().catch(() => {});
              }}
            />
            <div className="show-card-popup-body">
            <h2 id="sc-popup-title">Want us to walk you through it?</h2>
            <div className="show-card-popup-buttons">
              <Link href="/shows/new?guided=1" className="btn secondary" aria-label="Yes, walk me through it">Yes</Link>
              <button type="button" autoFocus aria-label="No thanks, I'll fill it in myself" onClick={() => setAskGuided(false)}>No</button>
            </div>
            </div>
          </div>
        </div>
      )}
      {/* Left column: the cover, like the show page. */}
      <div className="show-detail-aside">
        <div className="show-card-covers">
        <div className="show-card-cover-slot">
        <p className="show-card-art-label">Show cover</p>
        {/* The box itself is the upload: click it to pick a picture, or drop one on it. */}
        <div
          className={`show-detail-art show-card-art-drop${dragging ? " show-card-art-dragging" : ""}${coverPreview ? "" : " show-card-art-blank"}`}
          role="button"
          tabIndex={0}
          aria-label="Cover. Click to pick a picture, or drop one here."
          onClick={() => fileRef.current?.click()}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileRef.current?.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); pickCover(e.dataTransfer.files?.[0]); }}
        >
          {coverPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverPreview} alt="Your cover" />
          ) : (
            <>
              <span>{draft.title.trim() || "Your show's name"}</span>
              <small>Starter cover. Click or drop your own.</small>
            </>
          )}
        </div>
        <div className="show-card-cover-buttons">
          <button type="button" className="secondary" onClick={() => fileRef.current?.click()}>Edit</button>
          <button type="button" className="secondary" disabled={draft.cover === "free"} onClick={() => { setCoverFile(null); set({ cover: "free" }); }}>
            Remove
          </button>
        </div>
        {coverError && <p className="show-card-problems" role="alert">{coverError}</p>}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg"
          style={{ display: "none" }}
          onChange={(e) => { pickCover(e.target.files?.[0]); e.target.value = ""; }}
        />
        </div>
        <div className="show-card-cover-slot">
        <p className="show-card-art-label">Episode cover</p>
        <div
          className={`show-detail-art show-card-art-drop${episodeDragging ? " show-card-art-dragging" : ""}${episodePreview ? "" : " show-card-art-blank"}`}
          role="button"
          tabIndex={0}
          aria-label="Episode cover. Click to pick a picture, or drop one here."
          onClick={() => episodeRef.current?.click()}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); episodeRef.current?.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setEpisodeDragging(true); }}
          onDragLeave={() => setEpisodeDragging(false)}
          onDrop={(e) => { e.preventDefault(); setEpisodeDragging(false); pickEpisodeCover(e.dataTransfer.files?.[0]); }}
        >
          {episodePreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={episodePreview} alt="Your episode cover" />
          ) : (
            <>
              <span>Episode cover</span>
              <small>Uses the show cover until you add one.</small>
            </>
          )}
        </div>
        <input
          ref={episodeRef}
          type="file"
          accept="image/png,image/jpeg"
          style={{ display: "none" }}
          onChange={(e) => { pickEpisodeCover(e.target.files?.[0]); e.target.value = ""; }}
        />
        <div className="show-card-cover-buttons">
          <button type="button" className="secondary" onClick={() => episodeRef.current?.click()}>Edit</button>
          <button type="button" className="secondary" disabled={!episodeFile} onClick={() => setEpisodeFile(null)}>Remove</button>
        </div>
        </div>
        </div>
        {/* "When" sits under the covers so both columns stay even. */}
        <div className="show-card panel show-card-when">
            <section className="show-card-group">
              <h3 className="show-card-group-label">When</h3>
              <div className="show-card-fields">
                <div className="show-card-field">
                  <label id="sc-days-label">Which days</label>
                  <div className="show-card-days" role="group" aria-labelledby="sc-days-label">
                    {CARD_DAYS.map((day) => {
                      const on = draft.days.includes(day.iso);
                      return (
                        <button
                          key={day.iso}
                          type="button"
                          className={`show-card-day${on ? " show-card-day-on" : ""}`}
                          aria-pressed={on}
                          aria-label={day.long}
                          onClick={() => set({ days: on ? draft.days.filter((d) => d !== day.iso) : [...draft.days, day.iso].sort() })}
                        >
                          {day.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {draft.days.length > 0 && (
                  <div className="show-card-field show-card-when-step">
                    <label htmlFor="sc-time">What time</label>
                    <select id="sc-time" value={draft.time} onChange={(e) => set({ time: e.target.value })}>
                      <option value="">Pick a time</option>
                      {CARD_TIMES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                )}
                {draft.days.length === 0 && (
                  <p className="muted show-card-note">No days picked: episodes are made only when you press Make.</p>
                )}
              </div>
            </section>
        </div>
      </div>

      {/* Right column: a blank show page to fill in. */}
      <div className="show-detail-main">
        <p className="eyebrow">New NEON Podcast</p>
        <label htmlFor="sc-title" className="show-card-sr">Show name (needed)</label>
        <input
          id="sc-title"
          className="show-detail-title show-card-title"
          value={draft.title}
          placeholder={CARD_NAME_EXAMPLES.title}
          maxLength={200}
          onChange={(e) => set({ title: e.target.value })}
          aria-invalid={tried && !draft.title.trim()}
        />
        <label htmlFor="sc-about" className="show-card-sr">About the show</label>
        <textarea
          id="sc-about"
          className="show-detail-description show-card-about"
          rows={2}
          placeholder={about.example}
          value={draft.text.about ?? ""}
          maxLength={1000}
          onChange={(e) => setText("about", e.target.value)}
        />
        <p className="muted">
          Fill in what you like. Only the name is needed, and Edit show changes any of it later.{" "}
          <button type="button" className="show-card-link" onClick={() => setAskGuided(true)}>Want help filling it in?</button>
        </p>

        <div className="show-card panel">
          <section className="show-card-group">
            <h3 className="show-card-group-label">The show</h3>
            <div className="show-card-fields">
              <div className="show-card-field">
                <label id="sc-genre-label">Genre <span className="muted">(pick one)</span></label>
                <ul className="genre-tags show-card-genres" aria-labelledby="sc-genre-label">
                  {CARD_GENRES.map((g) => {
                    const on = draft.genres.includes(g.id);
                    return (
                      <li key={g.id}>
                        <button type="button" className={`genre-tag show-card-genre${on ? " genre-tag-active" : ""}`} aria-pressed={on} onClick={() => toggleGenre(g.id)}>
                          {g.label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="show-card-field">
                <label id="sc-type-label">Type of show <span className="muted">(pick one)</span></label>
                <ul className="genre-tags show-card-genres" aria-labelledby="sc-type-label">
                  {[...SHOW_TYPES.map((t) => ({ id: t.id, label: t.label })), { id: SHOW_TYPE_OTHER, label: "Something else" }].map((t) => {
                    const on = draft.show_type === t.id;
                    return (
                      <li key={t.id}>
                        <button type="button" className={`genre-tag show-card-genre${on ? " genre-tag-active" : ""}`} aria-pressed={on} onClick={() => set({ show_type: on ? "" : t.id })}>
                          {t.label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {draft.show_type === SHOW_TYPE_OTHER && (
                  <input
                    aria-label="What type of show?"
                    value={draft.show_type_other}
                    placeholder="e.g. A call-in advice show"
                    maxLength={300}
                    autoFocus
                    onChange={(e) => set({ show_type_other: e.target.value })}
                  />
                )}
              </div>
              {showBoxes.map((b) => (
                <TextBox key={b.id} id={b.id} label={b.label} rows={b.rows} example={b.example} value={draft.text[b.id] ?? ""} onChange={setText} />
              ))}
              {(CARD_GROUPS[0].pills ?? []).map((p) => (
                <PillRow key={p.id} pill={p} value={draft.picks[p.id] ?? ""} onPick={setPick} />
              ))}
              <div className="show-card-field">
                <label id="sc-length-label">Episode length</label>
                <ul className="genre-tags show-card-genres" aria-labelledby="sc-length-label">
                  {CARD_LENGTHS.map((m) => {
                    const on = draft.minutes === m;
                    return (
                      <li key={m}>
                        <button type="button" className={`genre-tag show-card-genre${on ? " genre-tag-active" : ""}`} aria-pressed={on} onClick={() => set({ minutes: on ? "" : m })}>
                          {m} min
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className="muted show-card-note">{lengthNote(draft.minutes)}</p>
              </div>
            </div>
          </section>

          <section className="show-card-group">
            <h3 className="show-card-group-label">The hosts</h3>
            <div className="show-card-fields">
              <div className="show-card-pair">
                <div className="show-card-field">
                  <label htmlFor="sc-host1">Host 1 name</label>
                  <input id="sc-host1" value={draft.hosts[0].name} placeholder={CARD_NAME_EXAMPLES.host1} maxLength={60} onChange={(e) => setHost(0, { name: e.target.value })} />
                </div>
                <div className="show-card-field">
                  <label htmlFor="sc-voice1">Host 1 voice</label>
                  {voiceSelect(0, "sc-voice1")}
                </div>
              </div>
              <TextBox id="host1" label="Host 1 personality" rows={2} example={CARD_GROUPS[1].boxes[0].example} value={draft.text.host1 ?? ""} onChange={setText} />
              <div className="show-card-pair">
                <div className="show-card-field">
                  <label htmlFor="sc-host2">Host 2 name</label>
                  <input id="sc-host2" value={draft.hosts[1].name} placeholder={CARD_NAME_EXAMPLES.host2} maxLength={60} onChange={(e) => setHost(1, { name: e.target.value })} />
                </div>
                <div className="show-card-field">
                  <label htmlFor="sc-voice2">Host 2 voice</label>
                  {voiceSelect(1, "sc-voice2")}
                </div>
              </div>
              {twoHosts && (
                <>
                  <TextBox id="host2" label="Host 2 personality" rows={2} example={CARD_GROUPS[1].boxes[1].example} value={draft.text.host2 ?? ""} onChange={setText} />
                  <TextBox id="together" label={CARD_GROUPS[1].boxes[2].label} rows={2} example={CARD_GROUPS[1].boxes[2].example} value={draft.text.together ?? ""} onChange={setText} />
                </>
              )}
              {!draft.hosts[0].name.trim() && !twoHosts && (
                <p className="muted show-card-note">No name? The host will be a narrator who never says a name.</p>
              )}
            </div>
          </section>

          {CARD_GROUPS.slice(2).map((g) => (
            <section key={g.id} className="show-card-group">
              <h3 className="show-card-group-label">{g.label}</h3>
              <div className="show-card-fields">
                {(g.pills ?? []).map((p) => (
                  <PillRow key={p.id} pill={p} value={draft.picks[p.id] ?? ""} onPick={setPick} />
                ))}
                {g.boxes.map((b) => (
                  <TextBox key={b.id} id={b.id} label={b.label} rows={b.rows} example={b.example} value={draft.text[b.id] ?? ""} onChange={setText} />
                ))}
              </div>
            </section>
          ))}

        </div>

        <div className="show-card-foot">
          <label className="show-card-check">
            <input type="checkbox" checked={makeFirst} onChange={(e) => setMakeFirst(e.target.checked)} />
            Make the first episode right away
          </label>
          {tried && problems.length > 0 && (
            <ul className="show-card-problems" role="alert">
              {problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
          {error && <p className="show-card-problems" role="alert">{error}</p>}
          {progress && <p className="muted" role="status">{progress}</p>}
          <button type="button" onClick={create} disabled={busy}>
            {busy ? "Working on it…" : "Create show"}
          </button>
          <p className="muted">{SHOWS_STAY} See the <Link href="/terms#your-shows">Terms</Link>.</p>
        </div>
      </div>
    </section>
  );
}

// What the length pick means for the writer: minutes and words.
function lengthNote(minutes: string): string {
  const m = cardMinutes(minutes);
  const w = targetWords(m).target.toLocaleString("en-US");
  return minutes ? `About ${w} words of script, read at about ${WORDS_PER_MINUTE} words a minute.` : `Not picked: episodes aim for ${m} minutes (about ${w} words).`;
}

function PillRow(props: { pill: CardPill; value: string; onPick: (id: string, v: string) => void }) {
  const labelId = `sc-${props.pill.id}-label`;
  return (
    <div className="show-card-field">
      <label id={labelId}>{props.pill.label}</label>
      <ul className="genre-tags show-card-genres" aria-labelledby={labelId}>
        {props.pill.choices.map((c) => {
          const on = props.value === c;
          return (
            <li key={c}>
              <button type="button" className={`genre-tag show-card-genre${on ? " genre-tag-active" : ""}`} aria-pressed={on} onClick={() => props.onPick(props.pill.id, on ? "" : c)}>
                {c}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TextBox(props: { id: string; label: string; rows: number; example: string; value: string; onChange: (id: string, v: string) => void }) {
  const fieldId = `sc-${props.id}`;
  return (
    <div className="show-card-field">
      <label htmlFor={fieldId}>{props.label}</label>
      <textarea
        id={fieldId}
        className="show-card-text"
        rows={props.rows}
        placeholder={props.example}
        value={props.value}
        maxLength={4000}
        onChange={(e) => props.onChange(props.id, e.target.value)}
      />
    </div>
  );
}
