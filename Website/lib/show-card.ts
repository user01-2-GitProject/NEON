// The simple new-show card (jimmy, Dec 17): one page, organized boxes, no
// one-question-per-page walk. The guided wizard is still there for people
// who want it (/shows/new?guided=1).
//
// Every box is one section of the show plan the writer reads before each
// episode, with the same "## Heading" the wizard writes, so a show made from
// the card reads exactly like one made from the wizard. Only the name is
// required; empty boxes are left out of the plan.

import { GENRES } from "@/lib/genres";
import { HOST_PRESETS } from "@/lib/voices";

/** One free-text box on the card. `heading` is the plan section it writes. */
export interface CardBox {
  id: string;
  label: string;
  heading: string;
  example: string;
  rows: number;
  /** Boxes that share a heading go in one section; each answer then gets
   * this lead-in ("Location: …"). */
  lead?: string;
}

/** A row of pick-one pills. The pick goes in the plan as "- plan: choice"
 * under `heading`. Tap a picked pill again to clear it. */
export interface CardPill {
  id: string;
  label: string;
  heading: string;
  /** The lead-in written into the plan ("Tone", "Humor", …). */
  plan: string;
  choices: string[];
}

/** A row group on the card ("The show", "The hosts", …). Pills show
 * above the boxes, except where `pillsAfter` puts them below. */
export interface CardGroup {
  id: string;
  label: string;
  boxes: CardBox[];
  pills?: CardPill[];
  pillsAfter?: boolean;
}

// Ghosted examples come from District Daily Dose, jimmy's DC sports show.
export const CARD_GROUPS: CardGroup[] = [
  {
    id: "show",
    label: "The show",
    boxes: [
      { id: "about", label: "About", heading: "About the show", rows: 2, example: "A daily Washington DC sports show: the scores, the news and the banter, every morning." },
      { id: "format", label: "Format", heading: "Format", rows: 2, example: "News. Scores first, then the news, then the banter." },
      { id: "audience", label: "Target audience", heading: "Who it's for", rows: 2, example: "Washington DC sports fans, and anyone in DC, Northern Virginia or Southern Maryland who wants the morning's scores in one short listen." },
      { id: "location", label: "Location", heading: "Setting", lead: "Location", rows: 1, example: "Washington DC, Northern Virginia and Southern Maryland." },
      { id: "time_period", label: "Time period", heading: "Setting", lead: "Time", rows: 1, example: "Today: last night's games and this morning's news." },
      { id: "topics", label: "Topics", heading: "Topics", rows: 1, example: "Sports, weather." },
      { id: "shape", label: "Episode shape", heading: "Episode shape", rows: 2, example: "7 stories. Scores first, then the news, then the banter." },
    ],
    pillsAfter: true,
    pills: [
      { id: "second_person", label: "Talk to the listener as \"you\"", heading: "Episode shape", plan: "Talk to the listener as 'you'", choices: ["Yes", "No"] },
      { id: "say_date", label: "Say today's date at the start", heading: "Episode shape", plan: "Say today's date at the start", choices: ["Yes", "No"] },
    ],
  },
  {
    id: "hosts",
    label: "The hosts",
    boxes: [
      { id: "host1", label: "Host 1", heading: "Host 1", rows: 2, example: "Sonny is the old-school voice. He reads the opening plug, the scores and the betting lines." },
      { id: "host2", label: "Host 2", heading: "Host 2", rows: 2, example: "Coach is a larger-than-life, hard-nosed football coach. He reads the news and the closing plug." },
      { id: "together", label: "How they work together", heading: "Hosts", rows: 2, example: "Banter. They disagree sometimes and rib each other while backing up their takes." },
    ],
  },
  {
    id: "style",
    label: "Voice & style",
    pills: [
      { id: "tone", label: "Tone", heading: "Voice & style", plan: "Tone", choices: ["Serious", "Calm", "Warm", "Playful", "Hype"] },
      { id: "humor", label: "Humor", heading: "Voice & style", plan: "Humor", choices: ["None", "A little", "A lot"] },
      { id: "pov", label: "Point of view", heading: "Voice & style", plan: "Point of view", choices: ["Neutral", "Both sides", "Leans left", "Leans right"] },
      { id: "language", label: "Language", heading: "Voice & style", plan: "Language", choices: ["Family friendly", "Some mild language", "Explicit"] },
      { id: "depth", label: "How deep", heading: "Voice & style", plan: "Depth", choices: ["Quick overview", "Some detail", "Deep dive"] },
      { id: "knowledge", label: "Listeners already know", heading: "Voice & style", plan: "Listeners already know", choices: ["Nothing", "The basics", "A lot"] },
      { id: "speed", label: "How fast they talk", heading: "Voice & style", plan: "Speaking speed", choices: ["Normal", "Concise", "Fast", "Very fast"] },
    ],
    boxes: [
      { id: "style", label: "Anything else about how it sounds", heading: "Voice & style", rows: 2, example: "Light and airy, like a morning radio show. Sonny talks like an old ballpark announcer." },
    ],
  },
  {
    id: "facts",
    label: "Facts & sources",
    pills: [
      { id: "numbers", label: "Numbers and stats", heading: "Facts & sources", plan: "Numbers and stats", choices: ["Rarely", "When they help", "All of them"] },
      { id: "cite", label: "Say where facts come from", heading: "Facts & sources", plan: "Say where facts come from", choices: ["Always", "Sometimes", "Never"] },
    ],
    boxes: [
      { id: "facts", label: "Sources to use or name", heading: "Facts & sources", rows: 2, example: "AP, ESPN and the teams' official sites. Never use rumor accounts." },
    ],
  },
  {
    id: "rules",
    label: "The rules",
    boxes: [
      { id: "important", label: "What matters most", heading: "What matters most", rows: 3, example: "Washington first, every time. NFL, then NBA, then NHL, then MLB, in the scores and in the news." },
      { id: "rules", label: "Hard rules", heading: "Hard rules", rows: 3, example: "Never tell people they should bet. Never say the rules out loud on the air." },
      { id: "anything", label: "Anything else", heading: "Anything else about the show", rows: 3, example: "It's OK to run long on a really big news day." },
    ],
  },
];

// The show-type pills (pick one). "Something else" opens a text box.
export const SHOW_TYPES: { id: string; label: string; plan: string }[] = [
  { id: "documentary", label: "Documentary", plan: "Documentary style: informative, researched, told like a well-made documentary." },
  { id: "talk", label: "Talk show", plan: "Talk show: hosts talking and bantering, opinions and back-and-forth." },
  { id: "news", label: "News report", plan: "News report: straight news, read clearly, the facts first." },
  { id: "lecture", label: "Lecture", plan: "Lecture: teaches the listener one subject step by step, like a good class." },
  { id: "story", label: "Storytelling", plan: "Storytelling: one story told from start to finish, with suspense and detail." },
  { id: "interview", label: "Interview", plan: "Interview: one host asks, the other answers as the guest or expert." },
  { id: "debate", label: "Debate", plan: "Debate: hosts take opposite sides and argue it out fairly." },
];
export const SHOW_TYPE_OTHER = "other";

export const CARD_BOXES: CardBox[] = CARD_GROUPS.flatMap((g) => g.boxes);
export const CARD_PILLS: CardPill[] = CARD_GROUPS.flatMap((g) => g.pills ?? []);

export interface CardHost {
  name: string;
  voice: string; // a HOST_PRESETS id
}

/** free = the starter cover made from the name; upload = their own
 * picture, sent right after Create. (No AI-painted covers: jimmy, Dec 17.) */
export type CardCover = "free" | "upload";

export interface ShowCardDraft {
  title: string;
  genres: string[]; // at most one GENRES slug (jimmy: one genre per show)
  cover: CardCover;
  hosts: [CardHost, CardHost];
  /** ISO weekdays picked (1 = Mon … 7 = Sun). None = only when they press Make. */
  days: number[];
  time: string; // HH:MM, or "" until they pick one
  minutes: string;
  /** A SHOW_TYPES id, SHOW_TYPE_OTHER, or "". */
  show_type: string;
  /** What they typed when show_type is SHOW_TYPE_OTHER. */
  show_type_other: string;
  /** Free-text boxes, keyed by CardBox.id. */
  text: Record<string, string>;
  /** Pill picks, keyed by CardPill.id; the value is one of its choices. */
  picks: Record<string, string>;
}

export const EMPTY_SHOW_CARD: ShowCardDraft = {
  title: "",
  genres: [],
  cover: "free",
  hosts: [
    { name: "", voice: "sterling" },
    { name: "", voice: "ellen" },
  ],
  days: [],
  time: "",
  minutes: "",
  show_type: "",
  show_type_other: "",
  text: {},
  picks: {},
};

export const CARD_NAME_EXAMPLES = { title: "District Daily Dose", host1: "Sonny", host2: "Coach (leave blank for one host)" };

// The "When" row: seven day boxes, Monday first.
export const CARD_DAYS: { iso: number; short: string; long: string }[] = [
  { iso: 1, short: "Mon", long: "Monday" },
  { iso: 2, short: "Tue", long: "Tuesday" },
  { iso: 3, short: "Wed", long: "Wednesday" },
  { iso: 4, short: "Thu", long: "Thursday" },
  { iso: 5, short: "Fri", long: "Friday" },
  { iso: 6, short: "Sat", long: "Saturday" },
  { iso: 7, short: "Sun", long: "Sunday" },
];

// The time pull-down: every half hour, as "HH:MM" with a friendly label.
export const CARD_TIMES: { value: string; label: string }[] = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = i % 2 ? "30" : "00";
  return { value: `${String(h).padStart(2, "0")}:${m}`, label: `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}` };
});

// Episode length pills, in minutes. None picked = DEFAULT_CARD_MINUTES.
// Tops out at about 30 (jimmy, Dec 24: "30 mins has never been achieved").
export const CARD_LENGTHS = ["5", "10", "15", "20", "30"];
export const DEFAULT_CARD_MINUTES = 10;
export function cardMinutes(minutes: string): number {
  const m = Number(minutes);
  return Number.isInteger(m) && m >= 1 && m <= 120 ? m : DEFAULT_CARD_MINUTES;
}

// The genre bar's genres, as the card's dropdown.
export const CARD_GENRES = GENRES.map((g) => ({ id: g.slug, label: g.label }));

// Genre → the category the writer and fact-check read. Genres with no
// special recipe are "other".
const GENRE_CATEGORY: Record<string, string> = {
  news: "news",
  global: "news",
  history: "history",
  tech: "tech",
  "true-crime": "truecrime",
};

export const NARRATOR = "Narrator";

function voiceFor(presetId: string): string {
  return (HOST_PRESETS.find((p) => p.id === presetId) ?? HOST_PRESETS[0]).voice;
}

/** Old drafts from localStorage may be missing fields; fill them in. */
export function cleanShowCard(raw: unknown): ShowCardDraft {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<ShowCardDraft>;
  const str = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);
  const host = (v: unknown, i: 0 | 1): CardHost => {
    const h = (v && typeof v === "object" ? v : {}) as Partial<CardHost>;
    return { name: str(h.name, ""), voice: str(h.voice, EMPTY_SHOW_CARD.hosts[i].voice) };
  };
  const hosts = Array.isArray(r.hosts) ? r.hosts : [];
  const text: Record<string, string> = {};
  if (r.text && typeof r.text === "object") {
    for (const b of CARD_BOXES) {
      const v = (r.text as Record<string, unknown>)[b.id];
      if (typeof v === "string") text[b.id] = v;
    }
  }
  const picks: Record<string, string> = {};
  if (r.picks && typeof r.picks === "object") {
    for (const p of CARD_PILLS) {
      const v = (r.picks as Record<string, unknown>)[p.id];
      if (typeof v === "string" && p.choices.includes(v)) picks[p.id] = v;
    }
  }
  return {
    title: str(r.title, ""),
    genres: Array.isArray(r.genres) ? r.genres.filter((g): g is string => CARD_GENRES.some((x) => x.id === g)).slice(0, 1) : [],
    // A picked file can't survive a reload, so a saved "upload" goes back to free.
    cover: "free",
    hosts: [host(hosts[0], 0), host(hosts[1], 1)],
    days: Array.isArray(r.days) ? [...new Set(r.days.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= 7))].sort() : [],
    time: str(r.time, EMPTY_SHOW_CARD.time),
    minutes: CARD_LENGTHS.includes(str(r.minutes, "")) ? str(r.minutes, "") : "",
    show_type: r.show_type === SHOW_TYPE_OTHER || SHOW_TYPES.some((t) => t.id === r.show_type) ? (r.show_type as string) : "",
    show_type_other: str(r.show_type_other, ""),
    text,
    picks,
  };
}

// What's still missing before Create. Only the show's name is required.
export function showCardProblems(d: ShowCardDraft): string[] {
  const out: string[] = [];
  const title = d.title.trim();
  if (!title) out.push("Give your show a name.");
  if (title.length > 200) out.push("The show's name is too long. Keep it under 200 letters.");
  if (d.days.length && !d.time) out.push("Choose a time for your selected days.");
  if (!d.days.length && d.time) out.push("Choose at least one day or clear the time.");
  const [a, b] = d.hosts.map((h) => h.name.trim().toLowerCase());
  if (a && b && a === b) out.push("The two hosts need different names.");
  if (!a && b) out.push("Host 2 has a name but Host 1 doesn't. Give Host 1 a name too.");
  return out;
}

function namedHosts(d: ShowCardDraft): CardHost[] {
  return d.hosts.filter((h) => h.name.trim());
}

function showTypePlan(d: ShowCardDraft): string {
  if (d.show_type === SHOW_TYPE_OTHER) return d.show_type_other.trim();
  return SHOW_TYPES.find((t) => t.id === d.show_type)?.plan ?? "";
}

// The show plan the writer reads before every episode.
export function showCardBody(d: ShowCardDraft): string {
  const parts: string[] = [];
  const named = namedHosts(d);
  if (named.length) parts.push(`Hosts: ${named.map((h) => h.name.trim()).join(", ")}`);
  else parts.push("## Narrator\nThe host has no name. Never give them a name, and never have them introduce themselves by name.");
  const twoHosts = named.length === 2;
  const type = showTypePlan(d);
  if (type) parts.push(`## Show type\n${type}`);
  // Sections in card order; boxes and pills sharing a heading land in one
  // section, pill picks first, then what they typed.
  const sections = new Map<string, { picks: string[]; text: string[] }>();
  const section = (h: string) => {
    let sec = sections.get(h);
    if (!sec) sections.set(h, (sec = { picks: [], text: [] }));
    return sec;
  };
  for (const g of CARD_GROUPS) {
    for (const box of g.boxes) {
      if (!twoHosts && (box.id === "host2" || box.id === "together")) continue;
      const v = (d.text[box.id] ?? "").trim();
      if (v) section(box.heading).text.push(box.lead ? `- ${box.lead}: ${v}` : v);
    }
    for (const pill of g.pills ?? []) {
      const v = d.picks[pill.id];
      if (v && pill.choices.includes(v)) section(pill.heading).picks.push(`- ${pill.plan}: ${v}`);
    }
  }
  for (const [heading, sec] of sections) parts.push(`## ${heading}\n${[...sec.picks, ...sec.text].join("\n")}`);
  return parts.join("\n\n");
}

// The card as the spec /api/shows/spec takes.
export function showCardSpec(d: ShowCardDraft, timezone: string) {
  const named = namedHosts(d);
  const hosts = named.length
    ? named.map((h) => ({ name: h.name.trim(), voice: voiceFor(h.voice) }))
    : [{ name: NARRATOR, voice: voiceFor(d.hosts[0].voice) }];
  // Picked days air on those days at the picked time; no days (or no time
  // yet) means the show only makes episodes when they press Make.
  const days = [...new Set(d.days.filter((n) => n >= 1 && n <= 7))].sort();
  const timeOk = /^([01]\d|2[0-3]):[0-5]\d$/.test(d.time);
  const cadence = days.length && timeOk ? (days.length === 7 ? "daily" : "days") : "manual";
  const time = timeOk ? d.time : "08:00";
  const genres = CARD_GENRES.filter((g) => d.genres.includes(g.id)).map((g) => g.id).slice(0, 1);
  const category = genres.map((g) => GENRE_CATEGORY[g]).find(Boolean) ?? "other";
  return {
    title: d.title.trim(),
    tagline: (d.text.about ?? "").trim(),
    category,
    genres,
    hosts,
    cadence,
    ...(cadence === "days" ? { days } : {}),
    schedule_time: time,
    timezone: timezone || "America/New_York",
    target_minutes: cardMinutes(d.minutes),
    language: "en",
    explicit: d.picks.language === "Explicit",
    narration_mode: "auto",
    image_url: "",
    body: showCardBody(d),
    pronunciations: [],
  };
}
