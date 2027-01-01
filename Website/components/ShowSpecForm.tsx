"use client";

import { myTimeZone } from "@/lib/time-zone";
import TrickyWordsFinder from "@/components/TrickyWordsFinder";
import { formatTrickyWords, parseTrickyWords } from "@/lib/pronounce";
import { useRouter } from "next/navigation";
import { useHearVoice } from "@/components/useHearVoice";
import { useEffect, useRef, useState } from "react";
import { CADENCES, CADENCE_LABELS, DAY_SHORT } from "@/lib/cadence";
import { GENRES } from "@/lib/genres";
import VoiceWordChips from "@/components/VoiceWordChips";
import { TIMEZONE_OPTIONS, HOST_PRESETS, VOICE_CATALOG, VOICE_GENDERS, ELEVENLABS_SIGNUP_URL, creditedLabel, describedLabel, needsOwnKey, reservedFor, voiceFits, type CatalogVoice } from "@/lib/voices";
import {
  BODY_TEMPLATE,
  MAX_SHOW_GENRES,
  emptyShowSpec,
  parseShowMd,
  toShowMd,
  validateShowSpec,
  type ShowSpec,
} from "@/lib/show-spec";
import {
  EMPTY_ANSWERS,
  TONE_IDEAS,
  cleanImageUrl,
  composeBody,
  joinBrief,
  splitBrief,
  taglineFrom,
  type BriefLayout,
  type GuidedAnswers,
} from "@/lib/show-wizard";
import { clashLabels, mergeSpecs } from "@/lib/spec-merge";
import { needsFreshEpisodes } from "@/lib/show-kind";
import { makeAheadLine } from "@/lib/make-ahead";

const DRAFT_KEY = "neon:new-show-draft";
// Tops out at about 30 (jimmy, Dec 24). A show already set longer keeps its
// length: it still shows in the list so saving other fields never changes it.
const LENGTHS = [3, 5, 10, 15, 20, 30];

const localZone = () => myTimeZone("UTC");
const freshSpec = (): ShowSpec => ({ ...emptyShowSpec(), cadence: "daily", timezone: localZone() });

function friendly(err: string): string {
  if (err === "title is required") return "Give your show a name.";
  if (err.startsWith("timezone")) return "Pick a time zone like America/Detroit (under More options).";
  if (err.startsWith("schedule_time")) return "Pick a time for new episodes.";
  if (err.startsWith("target_minutes")) return "Pick how long each episode should be.";
  return err;
}

// New show in plain questions, in the order people think about a show. The
// answers become the show brief; "More options" holds everything else,
// including the full brief and the show file (.md) import/export.
// With editShowId the same form edits an existing show: it opens filled in
// with the show's current answers and saves over it (the show page's "Edit
// show" and "Edit schedule" buttons). Saving never touches episodes.
export default function ShowSpecForm({ editShowId }: { editShowId?: string } = {}) {
  const editing = Boolean(editShowId);
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [spec, setSpec] = useState<ShowSpec>(freshSpec);
  const [answers, setAnswers] = useState<GuidedAnswers>(EMPTY_ANSWERS);
  // null = the brief comes from the answers; a string = edited by hand or imported.
  const [rawBody, setRawBody] = useState<string | null>(null);
  // Editing: where each answer sits in the show's existing brief, so the
  // sections the questions don't cover are kept as they were.
  const [layout, setLayout] = useState<BriefLayout | null>(null);
  const [pronText, setPronText] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  // Fish Audio's library is too big to ship in the page; it arrives from
  // /api/voices, and only when a Fish key can speak for this user.
  const [fishVoices, setFishVoices] = useState<CatalogVoice[]>([]);
  const { sample, hear: hearVoice } = useHearVoice();
  const [personal, setPersonal] = useState<Record<string, boolean>>({});
  const [mine, setMine] = useState<{ id: string; label: string }[]>([]);
  const [siteKeys, setSiteKeys] = useState(false);
  const [kokoro, setKokoro] = useState(false);
  const [pocket, setPocket] = useState(false);
  // The owner's own words for voices, and the words the list is narrowed by.
  const [ownWords, setOwnWords] = useState<Record<string, string[]>>({});
  const [voiceWords, setVoiceWords] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    fetch("/api/voices")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!live || !Array.isArray(data?.voices)) return;
        setPersonal(data.personal ?? {});
        if (Array.isArray(data.mine)) setMine(data.mine);
        setFishVoices((data.voices as CatalogVoice[]).filter((v) => v.source === "fish"));
        setSiteKeys(data.site_keys === true);
        setKokoro(data.available?.kokoro === true);
        setPocket(data.available?.pocket === true);
        setOwnWords(data.words && typeof data.words === "object" ? data.words : {});
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // Keep what's typed: restore an unsaved draft, save as you go, and warn
  // before leaving the page with unsaved work.
  const [dirty, setDirty] = useState(false);
  const restored = useRef(false);
  // The setup's fingerprint when it was loaded; sent back on save so a change
  // made meanwhile in the app (or another tab) isn't silently overwritten.
  const etag = useRef<string | null>(null);
  // The setup as loaded (and as this form tidies it), so a save that meets a
  // newer copy can keep both people's changes; see lib/spec-merge.ts.
  const baseRaw = useRef<ShowSpec | null>(null);
  const baseForm = useRef<ShowSpec | null>(null);
  const captureBase = useRef(false);
  // Both this form and a save made elsewhere changed the same thing.
  const [clash, setClash] = useState<{ labels: string[]; mine: ShowSpec; theirs: ShowSpec; fields: (keyof ShowSpec)[] } | null>(null);
  // Editing: this show's own cloned voices, offered in the voice picker.
  const [clones, setClones] = useState<{ voice: string; name: string }[]>([]);
  useEffect(() => {
    if (!editShowId) return;
    fetch(`/api/shows/${editShowId}/voices`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { voices: [] }))
      .then((d: { voices?: { voice: string; name: string }[] }) => setClones(d.voices || []))
      .catch(() => {});
  }, [editShowId]);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (editShowId) {
      fetch(`/api/shows/${editShowId}/spec?format=json`, { cache: "no-store" })
        .then((r) => {
          if (!r.ok) return Promise.reject(new Error("We couldn't load this show. Check your connection and refresh the page."));
          etag.current = r.headers.get("etag");
          return r.json();
        })
        .then((data: { spec: ShowSpec }) => {
          fill(data.spec);
          baseRaw.current = data.spec;
          captureBase.current = true;
        })
        .catch((err) => setErrors([err instanceof Error ? err.message : String(err)]));
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (saved?.spec && typeof saved.spec === "object") {
        setSpec((s) => ({ ...s, ...saved.spec }));
        if (saved.answers && typeof saved.answers === "object") setAnswers({ ...EMPTY_ANSWERS, ...saved.answers });
        setRawBody(typeof saved.rawBody === "string" ? saved.rawBody : null);
        setPronText(typeof saved.pronText === "string" ? saved.pronText : "");
        setDirty(true);
        setNotice("We kept what you typed last time.");
      }
    } catch {
      // A broken draft is ignored.
    }
  }, []);
  useEffect(() => {
    if (!dirty || editing) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ spec, answers, rawBody, pronText }));
    } catch {
      // Storage full or blocked: the leave warning still protects the draft.
    }
  }, [dirty, spec, answers, rawBody, pronText]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function startOver() {
    localStorage.removeItem(DRAFT_KEY);
    setDirty(false);
    setSpec(freshSpec());
    setAnswers(EMPTY_ANSWERS);
    setRawBody(null);
    setPronText("");
    setErrors([]);
    setNotice(null);
  }

  const set = <K extends keyof ShowSpec>(key: K, value: ShowSpec[K]) => {
    setDirty(true);
    setSpec((s) => ({ ...s, [key]: value }));
  };
  const answer = (key: keyof GuidedAnswers, value: string) => {
    setDirty(true);
    setAnswers((a) => ({ ...a, [key]: value }));
  };
  const host = (i: number) => spec.hosts[i] ?? { name: "", voice: "" };
  function setHost(i: number, field: "name" | "voice", value: string) {
    setDirty(true);
    setSpec((s) => {
      const hosts = [0, 1].map((j) => ({ ...(s.hosts[j] ?? { name: "", voice: "" }) }));
      hosts[i][field] = value;
      return { ...s, hosts: hosts.filter((h) => h.name || h.voice) };
    });
  }

  const body = rawBody ?? (layout ? joinBrief(layout, answers) : composeBody(answers));

  // Once a loaded setup has filled the boxes, remember it as the form would
  // send it, so untouched fields never count as changed.
  useEffect(() => {
    if (!captureBase.current) return;
    captureBase.current = false;
    baseForm.current = currentSpec();
  });

  // "word = how to say it" per line (lib/pronounce parseTrickyWords).
  function currentSpec(): ShowSpec {
    const pronunciations = parseTrickyWords(pronText);
    return {
      ...spec,
      title: spec.title.trim(),
      tagline: spec.tagline.trim() || taglineFrom(answers.about),
      image_url: cleanImageUrl(spec.image_url),
      body,
      pronunciations,
    };
  }

  // Open a saved show (or a show file) with every answer in its own box.
  // Only text before the first heading can't go in a box; then the full
  // brief under More options is used as is.
  function fill(parsed: ShowSpec) {
    setSpec(parsed);
    const split = splitBrief(parsed.body);
    if (split.layout.preamble) {
      setAnswers(EMPTY_ANSWERS);
      setLayout(null);
      setRawBody(parsed.body);
      setMoreOpen(true);
    } else {
      setAnswers(split.answers);
      setLayout(split.layout);
      setRawBody(null);
    }
    setPronText(formatTrickyWords(parsed.pronunciations));
  }

  async function importFile(file: File) {
    setNotice(null);
    const { spec: parsed, errors: errs } = parseShowMd(await file.text());
    setDirty(true);
    fill(parsed);
    setErrors(errs.map(friendly));
    if (!errs.length) setNotice(`Filled in from ${file.name}. Check it over, then press ${editing ? "Save changes" : "Create show"}.`);
  }

  function download() {
    const blob = new Blob([toShowMd(currentSpec())], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(spec.title || "show").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "show"}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const s = currentSpec();
    const errs = validateShowSpec(s);
    setErrors(errs.map(friendly));
    setNotice(null);
    if (errs.length) return;
    await save(s);
  }

  async function send(s: ShowSpec) {
    const res = await fetch(editShowId ? `/api/shows/${editShowId}/spec` : "/api/shows/spec", {
      method: editShowId ? "PUT" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(editShowId && etag.current ? { "If-Match": etag.current } : {}),
      },
      body: JSON.stringify({ spec: s }),
    });
    return { res, data: await res.json().catch(() => ({})) };
  }

  async function save(s: ShowSpec) {
    setBusy(true);
    setClash(null);
    try {
      let { res, data } = await send(s);
      // Saved elsewhere since this page loaded. Keep both sets of changes when
      // they touch different things, and ask only when they really clash.
      if (res.status === 412 && data.conflict && data.spec && baseRaw.current) {
        const theirs = data.spec as ShowSpec;
        const { merged, clashes } = mergeSpecs(baseRaw.current, s, theirs, baseForm.current ?? baseRaw.current);
        etag.current = typeof data.etag === "string" ? data.etag : res.headers.get("etag");
        baseRaw.current = theirs;
        baseForm.current = theirs;
        if (clashes.length) {
          setClash({ labels: clashLabels(clashes), mine: merged, theirs, fields: clashes });
          return;
        }
        ({ res, data } = await send(merged));
      }
      if (!res.ok) throw new Error((data.errors || [data.error || (editShowId ? "Couldn't save the changes" : "Couldn't create the show")]).join("\n"));
      if (!editShowId) localStorage.removeItem(DRAFT_KEY);
      setDirty(false);
      router.push(editShowId ? `/shows/${editShowId}?saved=1` : `/shows/${data.show.id}`);
      router.refresh();
    } catch (err) {
      setErrors((err instanceof Error ? err.message : String(err)).split("\n").map(friendly));
    } finally {
      setBusy(false);
    }
  }

  // The other save wins the fields that clash; everything else typed here stays.
  function takeTheirs() {
    if (!clash) return;
    const next = { ...clash.mine } as Record<keyof ShowSpec, unknown>;
    for (const f of clash.fields) next[f] = clash.theirs[f];
    fill(next as unknown as ShowSpec);
    setNotice(`Now showing the other version of ${clash.labels.join(" and ")}. Your other changes are still here. Press Save changes when you're ready.`);
    setClash(null);
  }

  const lengths = LENGTHS.includes(spec.target_minutes) ? LENGTHS : [...LENGTHS, spec.target_minutes].sort((a, b) => a - b);

  return (
    <div className="panel">
      <h2>{editing ? "Edit your show" : "Start a new show"}</h2>
      {editing ? (
        <div className="notice-safe" role="note">
          <strong>Your episodes are safe.</strong> This is not starting over. Your answers are already filled in.
          Change only what you want, then press Save changes. Nothing here deletes episodes. Changes only shape
          new episodes.
        </div>
      ) : (
        <p className="muted">Answer a few questions. You can change any of it later.</p>
      )}
      <input
        ref={fileRef}
        type="file"
        accept=".md,text/markdown,text/plain"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importFile(file);
          e.target.value = "";
        }}
      />
      <form onSubmit={submit}>
        <label htmlFor="spec-title">1. What&apos;s your show called?</label>
        <input
          id="spec-title"
          value={spec.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder="e.g. Diamond Hands"
          required
        />

        <label htmlFor="spec-about">2. What&apos;s it about?</label>
        <textarea
          id="spec-about"
          rows={4}
          value={answers.about}
          onChange={(e) => answer("about", e.target.value)}
          disabled={rawBody !== null}
          placeholder="e.g. A daily rundown of what moved the stock market, plus the meme-stock rumors everyone's talking about."
        />
        <p className="muted" style={{ marginTop: 4 }}>
          {rawBody !== null
            ? "You're using the full show brief under More options."
            : "A sentence or two is enough. More detail makes better episodes."}
        </p>

        <label htmlFor="spec-audience">3. Who&apos;s it for?</label>
        <textarea
          id="spec-audience"
          rows={2}
          value={answers.audience}
          onChange={(e) => answer("audience", e.target.value)}
          disabled={rawBody !== null}
          placeholder="e.g. Casual investors who don't watch the market all day"
        />

        <label htmlFor="spec-tone">4. How should it sound?</label>
        <textarea
          id="spec-tone"
          rows={2}
          value={answers.tone}
          onChange={(e) => answer("tone", e.target.value)}
          disabled={rawBody !== null}
          placeholder="e.g. Casual and funny, like two friends talking"
        />
        {rawBody === null ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            {TONE_IDEAS.map((idea) => (
              <button key={idea} type="button" className="secondary" onClick={() => answer("tone", idea)}>
                {idea}
              </button>
            ))}
          </div>
        ) : null}

        <label htmlFor="spec-important">What is the most important part of this podcast to you? (optional)</label>
        <textarea
          id="spec-important"
          rows={2}
          value={answers.important ?? ""}
          onChange={(e) => answer("important", e.target.value)}
          disabled={rawBody !== null}
          placeholder="e.g. Never take a side. Every listener should feel they got it straight."
        />

        <label htmlFor="spec-lookup">What should we look up before each episode? (optional)</label>
        <textarea
          id="spec-lookup"
          rows={3}
          value={answers.lookup ?? ""}
          onChange={(e) => answer("lookup", e.target.value)}
          disabled={rawBody !== null}
          placeholder={"e.g. This week's Commanders news, injuries and Sunday's game time.\nSites: commanders.com, espn.com"}
        />
        <p className="muted" style={{ marginTop: 4 }}>
          Leave it blank if your own files are enough. Each look-up costs about a cent. Add a &quot;Sites:&quot; line to only use the sites you trust.
        </p>

        <div id="schedule" style={{ scrollMarginTop: 16 }}>
        {editing ? <h3 style={{ marginTop: 20 }}>Schedule</h3> : null}
        <div className="row schedule-row">
          <div>
            <label htmlFor="spec-cadence">5. How often?</label>
            <select
              id="spec-cadence"
              value={spec.cadence}
              onChange={(e) => set("cadence", e.target.value as ShowSpec["cadence"])}
            >
              {CADENCES.map((c) => (
                <option key={c} value={c}>
                  {CADENCE_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          {spec.cadence !== "manual" ? (
            <div>
              <label htmlFor="spec-time">At what time?</label>
              <input
                id="spec-time"
                type="time"
                value={spec.schedule_time}
                onChange={(e) => set("schedule_time", e.target.value)}
              />
            </div>
          ) : null}
          <div>
            <label htmlFor="spec-minutes">6. How long?</label>
            <select
              id="spec-minutes"
              value={spec.target_minutes}
              onChange={(e) => set("target_minutes", Number(e.target.value))}
            >
              {lengths.map((m) => (
                <option key={m} value={m}>
                  About {m} minutes{LENGTHS.includes(m) ? "" : " (no longer offered)"}
                </option>
              ))}
            </select>
          </div>
        </div>
        {spec.cadence === "days" ? (
          <div style={{ marginTop: 8 }}>
            <span className="muted">Tap the days it should come out:</span>
            <div className="wizard-choices wizard-choices-row" role="group" aria-label="Days it comes out" style={{ flexWrap: "wrap", marginTop: 4 }}>
              {DAY_SHORT.map((label, i) => {
                const day = i + 1;
                const on = spec.days.includes(day);
                return (
                  <button
                    key={label}
                    type="button"
                    className={`wizard-choice${on ? " wizard-choice-selected" : ""}`}
                    aria-pressed={on}
                    onClick={() =>
                      set("days", on ? spec.days.filter((d) => d !== day) : [...spec.days, day].sort((a, b) => a - b))
                    }
                  >
                    <span className="wizard-choice-title">{label}</span>
                  </button>
                );
              })}
            </div>
            {spec.days.length === 0 ? <p className="error" style={{ marginTop: 4 }}>Pick at least one day.</p> : null}
          </div>
        ) : null}
        {spec.cadence !== "manual" ? (
          <p className="muted" style={{ marginTop: 4 }}>
            {spec.cadence === "twice_daily" ? "Twice a day means this time and 12 hours later. " : ""}
            Times are in {spec.timezone}.
          </p>
        ) : (
          <p className="muted" style={{ marginTop: 4 }}>Manual means episodes are made only when you press Generate.</p>
        )}
        {spec.cadence !== "manual" ? (() => {
          const fresh = needsFreshEpisodes({ id: editShowId ?? undefined, title: spec.title, style_guide: body, genres: spec.genres });
          return (
            <p className="wizard-make-ahead" role="note">
              <strong>{fresh ? "Made close to air." : "Made ahead of time."}</strong> {makeAheadLine(fresh)}
            </p>
          );
        })() : null}
        </div>

        <h3 id="genres" style={{ marginTop: 20, scrollMarginTop: 16 }}>Genres</h3>
        <span className="muted">Pick up to {MAX_SHOW_GENRES}. Your show appears on those genre pages.</span>
        <div className="wizard-choices wizard-choices-row" role="group" aria-label="Genres" style={{ flexWrap: "wrap", marginTop: 4 }}>
          {GENRES.map((genre) => {
            const on = spec.genres.includes(genre.slug);
            return (
              <button
                key={genre.slug}
                type="button"
                className={`wizard-choice${on ? " wizard-choice-selected" : ""}`}
                aria-pressed={on}
                disabled={!on && spec.genres.length >= MAX_SHOW_GENRES}
                onClick={() => set("genres", on ? spec.genres.filter((g) => g !== genre.slug) : [...spec.genres, genre.slug])}
              >
                <span className="wizard-choice-title">{genre.heading ?? genre.label}</span>
              </button>
            );
          })}
        </div>

        <h3 style={{ marginTop: 20 }}>Tricky words</h3>
        <label htmlFor="spec-pron" id="tricky-words">How should the host say them? (optional)</label>
        <p className="muted" style={{ marginTop: 0 }}>
          Names, short forms, or words the voice gets wrong. One per line: word = how to say it.
          Words that must never be said on air go here too, with what to say instead.
        </p>
        <textarea
          id="spec-pron"
          rows={4}
          value={pronText}
          onChange={(e) => {
            setDirty(true);
            setPronText(e.target.value);
          }}
          placeholder={"rebound = REE-bound\nRBI = R B I\nWembanyama = wem-ban-YAH-mah"}
        />
        <TrickyWordsFinder
          showId={editShowId}
          getText={() => [spec.title, body].join("\n\n")}
          have={parseTrickyWords(pronText).map((p) => p.term)}
          onAdd={(t, s) => {
            setDirty(true);
            setPronText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, "")}\n` : "") + `${t} = ${s}`);
          }}
        />

        <details open={moreOpen} onToggle={(e) => setMoreOpen((e.target as HTMLDetailsElement).open)} style={{ marginTop: 16 }}>
          <summary>More options (all optional)</summary>

          <label htmlFor="spec-tagline">Motto</label>
          <input
            id="spec-tagline"
            value={spec.tagline}
            onChange={(e) => set("tagline", e.target.value)}
            placeholder={taglineFrom(answers.about) || "e.g. Markets in five minutes."}
          />
          <p className="muted" style={{ marginTop: 4 }}>
            A short line shown under the show&apos;s name. Leave it blank and we&apos;ll use your first sentence.
          </p>

          <div className="row">
            <div>
              <label htmlFor="spec-host">Host name</label>
              <input id="spec-host" value={host(0).name} onChange={(e) => setHost(0, "name", e.target.value)} />
            </div>
            <div>
              <label htmlFor="spec-host2">Second host</label>
              <input id="spec-host2" list="host-names" value={host(1).name} onChange={(e) => setHost(1, "name", e.target.value)} />
            </div>
            <div>
              <label htmlFor="spec-voice">Voice</label>
              {(() => {
                const v = host(0).voice;
                const isKnown = !v || VOICE_CATALOG.some((o) => o.id === v) || fishVoices.some((o) => o.id === v) || mine.some((o) => o.id === v) || clones.some((o) => o.voice === v);
                const CUSTOM = "__custom__";
                const catalog = VOICE_CATALOG.map((o) => (ownWords[o.id] ? { ...o, sounds: ownWords[o.id] } : o));
                const offered = catalog.filter((o) => o.source === "kokoro" ? kokoro || o.id === v : o.source === "pocket" ? pocket || o.id === v : !reservedFor(o.id) || o.id === v);
                const fits = (o: CatalogVoice) => o.id === v || voiceFits(o, voiceWords);
                return (
                  <>
                    <VoiceWordChips voices={offered} picked={voiceWords} onPick={setVoiceWords} />
                    <select
                      id="spec-voice"
                      value={isKnown ? v : CUSTOM}
                      onChange={(e) => {
                        if (e.target.value === CUSTOM) setHost(0, "voice", " ");
                        else setHost(0, "voice", e.target.value);
                      }}
                    >
                      <option value="">Default (your Settings voice)</option>
                      {clones.length ? (
                        <optgroup label="Cloned voices (this show)">
                          {clones.map((o) => (
                            <option key={o.voice} value={o.voice}>{o.name} (cloned voice)</option>
                          ))}
                        </optgroup>
                      ) : null}
                      {mine.length ? (
                        <optgroup label="Your voices">
                          {mine.map((o) => (
                            <option key={o.id} value={o.id}>{o.label}</option>
                          ))}
                        </optgroup>
                      ) : null}
                      {/* Free voices, then premium ones, men then women within each. */}
                      {VOICE_GENDERS.map((g) => (
                        <optgroup key={`free-${g.id}`} label={`Free voices · ${g.label}`}>
                          {catalog.filter((o) => (o.source === "edge" || (o.source === "kokoro" && (kokoro || o.id === v)) || (o.source === "pocket" && (pocket || o.id === v))) && o.gender === g.id && fits(o)).map((o) => (
                            <option key={o.id} value={o.id}>{creditedLabel(o)}</option>
                          ))}
                        </optgroup>
                      ))}
                      {/* Nobody says who the volunteers are, so they aren't under men or women. */}
                      {offered.some((o) => !o.gender && fits(o)) ? (
                        <optgroup label="Free voices · Volunteers">
                          {offered.filter((o) => !o.gender && fits(o)).map((o) => (
                            <option key={o.id} value={o.id}>{creditedLabel(o)}</option>
                          ))}
                        </optgroup>
                      ) : null}
                      {VOICE_GENDERS.map((g) => (
                        <optgroup key={`premium-${g.id}`} label={`Premium voices${siteKeys ? "" : " (your own key)"} · ${g.label}`}>
                          {catalog.filter(
                            (o) => (o.source === "openai" || o.source === "assemblyai" || o.source === "elevenlabs") && o.gender === g.id && !reservedFor(o.id) && fits(o),
                          ).map((o) => {
                            const locked = !siteKeys && needsOwnKey(o.id, personal);
                            return (
                              <option key={o.id} value={o.id} disabled={locked}>{locked ? `🔒 ${creditedLabel(o)}` : creditedLabel(o)}</option>
                            );
                          })}
                        </optgroup>
                      ))}
                      {fishVoices.length ? (
                        <optgroup label="Fish Audio voices (paid)">
                          {fishVoices.map((o) => (
                            <option key={o.id} value={o.id}>{creditedLabel(o)}</option>
                          ))}
                        </optgroup>
                      ) : null}
                      <option value={CUSTOM}>Custom (type a voice name below)</option>
                    </select>
                    {(() => {
                      const pick = VOICE_CATALOG.find((o) => o.id === v) ?? fishVoices.find((o) => o.id === v) ?? mine.find((o) => o.id === v);
                      if (!pick) return null;
                      return (
                        <button
                          type="button"
                          className="secondary"
                          style={{ marginTop: 6 }}
                          disabled={sample?.state === "loading"}
                          aria-label={`Hear ${pick.label}`}
                          onClick={() => void hearVoice(pick.id, pick.label)}
                        >
                          {sample?.voice === v && sample.state === "loading" ? "Loading…" : sample?.voice === v && sample.state === "playing" ? "■ Stop" : "▶ Hear this voice"}
                        </button>
                      );
                    })()}
                    {sample?.state === "error" && sample.voice === v ? <p className="muted" style={{ marginTop: 4 }}>{sample.message}</p> : null}
                    <a href="/voices" className="muted" style={{ display: "block", marginTop: 4, fontSize: 12 }}>Manage voices: add your own, browse and listen →</a>
                    {!isKnown ? (
                      <input
                        style={{ marginTop: 6 }}
                        placeholder="A voice id, e.g. assemblyai:my-voice or openai:voice_123"
                        value={v.trim()}
                        onChange={(e) => setHost(0, "voice", e.target.value)}
                      />
                    ) : null}
                  </>
                );
              })()}
              <p className="muted" style={{ marginTop: 4, fontSize: 12 }}>
                Free voices cost nothing. For premium voices, add your own ElevenLabs, OpenAI, AssemblyAI or Fish Audio key on the Voices page.
                Want ElevenLabs for your own projects?{" "}
                <a href={ELEVENLABS_SIGNUP_URL} target="_blank" rel="noreferrer sponsored">Try ElevenLabs</a> (affiliate link).
              </p>
            </div>
          </div>
          {HOST_PRESETS.length ? (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
              {HOST_PRESETS.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setHost(0, "voice", h.voice);
                  }}
                  title={h.label}
                >
                  {describedLabel({ id: h.voice, label: h.label, sounds: ownWords[h.voice] })}
                </button>
              ))}
            </div>
          ) : null}

          <div className="row">
            <div>
              <label htmlFor="spec-narration">Who reads it?</label>
              <select
                id="spec-narration"
                value={spec.narration_mode}
                onChange={(e) => set("narration_mode", e.target.value as ShowSpec["narration_mode"])}
              >
                <option value="auto">The app reads it aloud</option>
                <option value="external">I&apos;ll record it myself</option>
              </select>
            </div>
            <div>
              <label htmlFor="spec-tz">Time zone</label>
              <input id="spec-tz" list="tz-list" value={spec.timezone} onChange={(e) => set("timezone", e.target.value)} />
              <datalist id="tz-list">
                {TIMEZONE_OPTIONS.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </div>
          </div>

          <label htmlFor="spec-video-url">External video podcast URL (optional)</label>
          <input
            id="spec-video-url"
            type="url"
            placeholder="https://…"
            value={spec.video_url}
            onChange={(e) => set("video_url", e.target.value)}
          />
          <p className="muted" style={{ marginTop: 4 }}>
            Add an HTTPS link to a video podcast hosted outside NEON. It will appear on the public show page.
          </p>

          <label htmlFor="spec-body">Full show brief</label>
          <textarea
            id="spec-body"
            rows={10}
            value={body}
            onChange={(e) => {
              setDirty(true);
              setRawBody(e.target.value);
            }}
          />
          <p className="muted" style={{ marginTop: 4 }}>
            This is what the host reads before every episode. It&apos;s built from your answers; editing it here
            replaces them.{" "}
            {rawBody !== null ? (
              <button type="button" className="linklike" onClick={() => setRawBody(null)}>
                Go back to my answers
              </button>
            ) : (
              <button
                type="button"
                className="linklike"
                onClick={() => {
                  setDirty(true);
                  setRawBody([body, BODY_TEMPLATE].filter(Boolean).join("\n\n"));
                }}
              >
                Add the detailed template (segments, sources, rules)
              </button>
            )}
          </p>

          <p className="muted" style={{ marginTop: 12 }}>
            Show file: a copy of everything on this page that you can keep or reuse.{" "}
            <button type="button" className="linklike" onClick={() => fileRef.current?.click()}>
              Fill in from a show file
            </button>{" "}
            ·{" "}
            <button type="button" className="linklike" onClick={download}>
              Save a copy as a file
            </button>
          </p>
        </details>

        {errors.length ? (
          <ul className="error">
            {errors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        ) : null}
        {notice ? (
          <p className="muted">
            {notice}{" "}
            {dirty && !editing ? (
              <button type="button" className="linklike" onClick={startOver}>
                Start over
              </button>
            ) : null}
          </p>
        ) : null}
        {clash ? (
          <div className="notice-safe" role="alert" style={{ marginTop: 14 }}>
            <strong>This show was saved from somewhere else after you opened it.</strong> It might have been
            another tab, the mobile app or one of your agents. You both changed {clash.labels.join(" and ")}. Your
            other changes are kept either way.
            <div style={{ marginTop: 10 }}>
              <button type="button" disabled={busy} onClick={() => void save(clash.mine)}>
                Keep my version
              </button>
              <button type="button" className="secondary" style={{ marginLeft: 8 }} disabled={busy} onClick={takeTheirs}>
                Use the other version
              </button>
            </div>
          </div>
        ) : null}
        <div style={{ marginTop: 14 }}>
          <button type="submit" disabled={busy || !spec.title.trim()}>
            {busy ? (editing ? "Saving…" : "Creating…") : editing ? "Save changes" : "Create show"}
          </button>
          {editing ? (
            <a className="btn secondary" style={{ marginLeft: 8 }} href={`/shows/${editShowId}`}>
              Cancel, change nothing
            </a>
          ) : null}
        </div>
      </form>
    </div>
  );
}
