// The in-app show creator: six short questions that become the same show
// spec the website's wizard sends (POST /api/shows/spec), plus the loop that
// drives one episode from "Generate now" to a playable mp3.
//
// Pure TypeScript (no React Native imports) so tests can run it directly.

// --- The six questions ------------------------------------------------------

export type ShowKind = "news" | "markets" | "history" | "tech" | "talk" | "truecrime" | "madeup" | "other";
export type Cadence = "manual" | "daily" | "weekdays" | "weekly";

export const KINDS: { id: ShowKind; label: string; blurb: string; host: string }[] = [
  { id: "news", label: "News", blurb: "What happened today, read calmly.", host: "sterling" },
  { id: "markets", label: "Markets", blurb: "A short rundown of what moved.", host: "sterling" },
  { id: "history", label: "History", blurb: "One story from the past, well told.", host: "arthur" },
  { id: "tech", label: "Tech", blurb: "Explain technology and what changed.", host: "sterling" },
  { id: "talk", label: "Banter / talk", blurb: "A host riffing on the week.", host: "ellen" },
  { id: "truecrime", label: "True crime", blurb: "A case, laid out piece by piece.", host: "charles" },
  { id: "madeup", label: "Made-up story", blurb: "A short fiction serial.", host: "nora" },
  { id: "other", label: "Something else", blurb: "We'll keep it simple.", host: "sterling" },
];

// The free Microsoft Edge voices the website offers as one-tap hosts
// (Website/lib/voices.ts HOST_PRESETS). Free voices only: they cost nothing.
export const HOSTS: { id: string; name: string; voice: string; blurb: string }[] = [
  { id: "sterling", name: "Sterling", voice: "edge:en-GB-RyanNeural", blurb: "British man. Calm, polished, never takes sides." },
  { id: "ellen", name: "Ellen", voice: "edge:en-US-AvaNeural", blurb: "American woman. Warm, chatty." },
  { id: "charles", name: "Charles", voice: "edge:en-US-ChristopherNeural", blurb: "American man. Deep, serious." },
  { id: "nora", name: "Nora", voice: "edge:en-US-EmmaNeural", blurb: "American woman. Bright, upbeat, quick." },
  { id: "arthur", name: "Arthur", voice: "edge:en-GB-ThomasNeural", blurb: "British man. Warm storyteller." },
  { id: "maeve", name: "Maeve", voice: "edge:en-IE-EmilyNeural", blurb: "Irish woman. Witty and warm." },
  { id: "jack", name: "Jack", voice: "edge:en-AU-WilliamNeural", blurb: "Australian man. Laid back, funny." },
  { id: "sage", name: "Sage", voice: "edge:en-US-MichelleNeural", blurb: "American woman. Calm teacher." },
];

export const CADENCES: { id: Cadence; label: string }[] = [
  { id: "manual", label: "Only when I tap Generate" },
  { id: "daily", label: "Every day" },
  { id: "weekdays", label: "Weekdays" },
  { id: "weekly", label: "Once a week" },
];

export const LENGTHS = [3, 5, 10, 15] as const;

export type CreatorDraft = {
  title: string;
  kind: ShowKind;
  about: string;
  audience: string;
  host: string; // HOSTS id
  hostName: string; // what the host is called on air; blank = the preset's name
  cadence: Cadence;
  time: string; // HH:MM, used when cadence isn't manual
  minutes: number;
  generateNow: boolean;
};

export const EMPTY_DRAFT: CreatorDraft = {
  title: "",
  kind: "news",
  about: "",
  audience: "",
  host: "sterling",
  hostName: "",
  cadence: "manual",
  time: "08:00",
  minutes: 5,
  generateNow: true,
};

export type StepId = "title" | "kind" | "about" | "audience" | "host" | "schedule";
export const STEPS: { id: StepId; question: string; help?: string }[] = [
  { id: "title", question: "What's your show called?", help: "You can change it later on the website." },
  { id: "kind", question: "What kind of show?", help: "Pick what's closest." },
  { id: "about", question: "What's it about, in a sentence or two?", help: "The writer reads this before every episode." },
  { id: "audience", question: "Who's it for?", help: "Optional. Helps the host pitch it right." },
  { id: "host", question: "Who hosts it?", help: "Free voices. Give them a name if you like." },
  { id: "schedule", question: "How often, and how long?", help: "New episodes arrive on their own if you pick a schedule." },
];

export const TITLE_MAX = 80;
export const ABOUT_MAX = 600;
export const AUDIENCE_MAX = 200;

/** The problem with this step's answer, or null when it's fine to go on. */
export function stepError(step: StepId, d: CreatorDraft): string | null {
  switch (step) {
    case "title": {
      const t = cleanTitle(d.title);
      if (!t) return "Give the show a name.";
      if (t.length > TITLE_MAX) return `Keep the name under ${TITLE_MAX} characters.`;
      return null;
    }
    case "about":
      if (d.about.trim().length < 10) return "Say a little more about what it's about.";
      if (d.about.length > ABOUT_MAX) return `Keep it under ${ABOUT_MAX} characters.`;
      return null;
    case "audience":
      return d.audience.length > AUDIENCE_MAX ? `Keep it under ${AUDIENCE_MAX} characters.` : null;
    case "host":
      if (!HOSTS.some((h) => h.id === d.host)) return "Pick a host.";
      return d.hostName.length > 40 ? "Keep the host's name short." : null;
    case "schedule":
      if (d.cadence !== "manual" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)) return "Use a time like 08:00.";
      return null;
    default:
      return null;
  }
}

/** Same as the website: a typed "N.E.O.N. - " prefix is dropped. */
export function cleanTitle(raw: string): string {
  return raw.replace(/^\s*N\.?\s*E\.?\s*O\.?\s*N\.?\s*[-–—]\s*/i, "").replace(/\s+/g, " ").trim();
}

/** Picking a kind also suggests its usual host, unless one was chosen by hand. */
export function withKind(d: CreatorDraft, kind: ShowKind, hostTouched: boolean): CreatorDraft {
  const host = hostTouched ? d.host : (KINDS.find((k) => k.id === kind)?.host ?? d.host);
  return { ...d, kind, host };
}

export type ShowSpecBody = {
  title: string;
  tagline: string;
  category: ShowKind;
  hosts: { name: string; voice: string }[];
  cadence: Cadence;
  schedule_time: string;
  timezone: string;
  target_minutes: number;
  language: string;
  explicit: boolean;
  narration_mode: "auto";
  image_url: string;
  body: string;
  pronunciations: never[];
};

function firstSentence(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const sentence = /^(.+?[.!?])(\s|$)/.exec(flat)?.[1] ?? flat;
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
}

/**
 * The spec POSTed to /api/shows/spec. The brief uses the same "##" headings
 * the website's wizard writes (Website/lib/show-wizard.ts), which the script
 * writer reads.
 */
export function buildSpec(d: CreatorDraft, timezone: string): ShowSpecBody {
  const host = HOSTS.find((h) => h.id === d.host) ?? HOSTS[0];
  const kind = KINDS.find((k) => k.id === d.kind) ?? KINDS[0];
  const sections = [
    `## Format\n${kind.label}: ${kind.blurb}`,
    `## About the show\n${d.about.trim()}`,
    d.audience.trim() ? `## Who it's for\n${d.audience.trim()}` : "",
  ].filter(Boolean);
  return {
    title: cleanTitle(d.title),
    tagline: firstSentence(d.about),
    category: kind.id,
    hosts: [{ name: d.hostName.trim() || host.name, voice: host.voice }],
    cadence: d.cadence,
    schedule_time: d.cadence === "manual" ? "08:00" : d.time,
    timezone: timezone || "UTC",
    target_minutes: d.minutes,
    language: "en",
    explicit: false,
    narration_mode: "auto",
    image_url: "",
    body: sections.join("\n\n"),
    pronunciations: [],
  };
}

// --- Generate now -----------------------------------------------------------

export type Usage = { episodes_used: number; episode_limit: number | null; role: string };

/** The line on the "Generate now?" confirmation. */
export function confirmText(usage: Usage | null): string {
  if (!usage || usage.episode_limit == null) return "NEON will write and record a new episode. It takes a few minutes.";
  const left = Math.max(0, usage.episode_limit - usage.episodes_used);
  if (left === 0) return `You've made all ${usage.episode_limit} episodes your plan includes in 30 days.`;
  return `This uses 1 of your ${left} episode${left === 1 ? "" : "s"} left on your plan. It takes a few minutes.`;
}

export function outOfEpisodes(usage: Usage | null): boolean {
  return Boolean(usage && usage.episode_limit != null && usage.episodes_used >= usage.episode_limit);
}

export type RunStatus = { status: string; error?: string | null; episodeId?: string | null };
export type Stage = "writing" | "recording" | "done" | "review" | "failed" | "cancelled";

export type RunApi = {
  run: (runId: string) => Promise<RunStatus>;
  /** Reports recording completion and whether review is holding the episode. */
  audio: (episodeId: string, runId: string) => Promise<boolean | { complete: boolean; published?: boolean }>;
};

export type DriveResult = { stage: "done" | "review"; episodeId: string } | { stage: "failed"; error: string } | { stage: "cancelled" };

/**
 * Drives a run the same way the website does (components/generation-client.ts):
 * wait for the script, then ask for audio one chunk at a time until it's done.
 * `isCancelled` is checked between every call; the caller sends the cancel
 * request to the server itself.
 */
export async function driveRun(
  runId: string,
  api: RunApi,
  opts: {
    onStage?: (stage: Stage, step?: number) => void;
    isCancelled?: () => boolean;
    delay?: (ms: number) => Promise<void>;
    pollMs?: number;
    maxPolls?: number;
  } = {},
): Promise<DriveResult> {
  const delay = opts.delay ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const pollMs = opts.pollMs ?? 3000;
  const maxPolls = opts.maxPolls ?? 400;
  const stop = () => Boolean(opts.isCancelled?.());
  try {
    opts.onStage?.("writing");
    let run: RunStatus | null = null;
    for (let i = 0; i < maxPolls; i++) {
      if (stop()) return { stage: "cancelled" };
      run = await api.run(runId);
      // Script done (the run carries its draft episode), or recording already
      // under way from an earlier visit: go straight to the audio steps.
      if (run.status !== "running" || run.episodeId) break;
      await delay(pollMs);
    }
    if (stop()) return { stage: "cancelled" };
    if (!run || (run.status === "running" && !run.episodeId)) return { stage: "failed", error: "Writing is taking longer than expected. Check back in a few minutes." };
    if (run.status === "cancelled") return { stage: "cancelled" };
    // No draft episode means the script itself failed. With one, the run is
    // done, mid-recording, or failed while recording; the server keeps the
    // chunks it already made, so the audio steps pick up where they stopped.
    if (!run.episodeId) return { stage: "failed", error: run.error || "The script couldn't be written. Try again." };

    const episodeId = run.episodeId;
    for (let step = 1; step <= maxPolls; step++) {
      if (stop()) return { stage: "cancelled" };
      opts.onStage?.("recording", step);
      const result = await api.audio(episodeId, runId);
      if (typeof result === "boolean" ? result : result.complete) {
        return { stage: typeof result !== "boolean" && result.published === false ? "review" : "done", episodeId };
      }
      await delay(pollMs);
    }
    return { stage: "failed", error: "Recording is taking longer than expected. Check back in a few minutes." };
  } catch (e) {
    if (stop()) return { stage: "cancelled" };
    return { stage: "failed", error: e instanceof Error ? e.message : "Something went wrong." };
  }
}

// --- Saved drafts -----------------------------------------------------------

/** An unfinished show kept on the phone, so closing the creator loses nothing. */
export type SavedDraft = { draft: CreatorDraft; index: number; hostTouched: boolean; savedAt: string };

/** Anything worth keeping? A fresh, untouched creator isn't. */
export function draftHasContent(d: CreatorDraft): boolean {
  return Boolean(d.title.trim() || d.about.trim() || d.audience.trim() || d.hostName.trim());
}

const str = (v: unknown, max: number, fallback: string) => (typeof v === "string" ? v.slice(0, max) : fallback);

/** Reads a saved draft back, dropping anything that doesn't fit today's questions. */
export function parseSavedDraft(raw: string | null | undefined): SavedDraft | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const d = (o.draft && typeof o.draft === "object" ? o.draft : {}) as Record<string, unknown>;
  const kind = KINDS.some((k) => k.id === d.kind) ? (d.kind as ShowKind) : EMPTY_DRAFT.kind;
  const cadence = CADENCES.some((k) => k.id === d.cadence) ? (d.cadence as Cadence) : EMPTY_DRAFT.cadence;
  const draft: CreatorDraft = {
    title: str(d.title, TITLE_MAX + 20, ""),
    kind,
    about: str(d.about, ABOUT_MAX, ""),
    audience: str(d.audience, AUDIENCE_MAX, ""),
    host: HOSTS.some((h) => h.id === d.host) ? (d.host as string) : EMPTY_DRAFT.host,
    hostName: str(d.hostName, 40, ""),
    cadence,
    time: str(d.time, 5, EMPTY_DRAFT.time),
    minutes: (LENGTHS as readonly number[]).includes(d.minutes as number) ? (d.minutes as number) : EMPTY_DRAFT.minutes,
    generateNow: typeof d.generateNow === "boolean" ? d.generateNow : EMPTY_DRAFT.generateNow,
  };
  if (!draftHasContent(draft)) return null;
  const index = typeof o.index === "number" && Number.isInteger(o.index) ? Math.max(0, Math.min(STEPS.length, o.index)) : 0;
  return {
    draft,
    index,
    hostTouched: o.hostTouched === true,
    savedAt: typeof o.savedAt === "string" ? o.savedAt : new Date(0).toISOString(),
  };
}

/** "Saved 3:42 PM" style time for the save buttons and the Create tab. */
export function savedTimeLabel(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "earlier";
  const time = at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return at.toDateString() === now.toDateString() ? time : `${at.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}
