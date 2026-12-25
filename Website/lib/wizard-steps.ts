// All the questions the show-setup wizard asks, in order, from the spec
// (https://claude.ai/artifact/UdfmFV6Nnf16j1UvhWuS2H). Each question is small
// and finger-friendly; everything is skippable except the show name. A `when`
// filter branches on earlier answers (for example, true-crime-only questions).
//
// The whole list is data, so extra questions can be added without touching
// the component. composeWizardBody() turns the answers into the show brief
// markdown the writer reads before every episode.
//
// Nov 25 2026 — jimmy's news-scoped trim against the 85-Q spec:
//   #6 multi-choice takeaway (max 2, conflicting choices grayed out),
//   #7 geo levels, #8 month/daily, new #9 topics, new #12 POV,
//   #16 novice/intermediate/expert, #21 story-count ranges,
//   #23 market asset-classes, #37 bits yes/no.
//   OUT for MVP: episode shape (#38–44: length, flow, teaser, open, close,
//   signoff — NEON plugs are hardcoded) and schedule/sources (#47–52:
//   cadence, time, sources — set on the show page after Create).

import { SHOW_FORMATS } from "@/lib/show-formats";
import { HOST_PRESETS, type HostPreset } from "@/lib/voices";

export type WizardType =
  | "text"
  | "textarea"
  | "choice"
  | "scale"
  | "yesno"
  | "multi"
  | "host"
  | "time";

export interface WizardStep {
  id: string;
  type: WizardType;
  question: string;
  help?: string;
  placeholder?: string;
  choices?: string[];
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
  required?: boolean;
  when?: (draft: WizardDraft) => boolean;
  // For `multi`: how many choices the person can pick before the rest gray out.
  maxPicks?: number;
  // For `multi`: mutually-conflicting sets. Picking a choice grays out every
  // other choice in any set it appears in. Spec example: picking "Laugh" grays
  // out "Stay informed" and "A good story" on the takeaway question.
  conflicts?: string[][];
  // For `text`/`textarea`: per-step cap. Textareas without one get 2000.
  maxLength?: number;
  // Section heading the body groups the answer under (markdown ## heading).
  // Answers with the same section are joined into one paragraph each.
  section?: string;
  // Which tab of the wizard this step belongs to. Defaults to "show".
  tab?: "show" | "host1" | "host2";
}

// The three tabs the wizard walks through, in order.
// Day choices for a weekly show, Monday first (ISO 1-7 by position).
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// Quick-pick release times offered in the wizard (HH:MM, the show's time
// zone). Any other minute, like 05:01, can be typed in the time box.
export const SCHEDULE_TIMES = ["06:00", "07:00", "08:00", "09:00", "12:00", "15:00", "17:00", "18:00", "20:00"];

// The walk is split into chapters, like a book: the wizard shows which one
// you're in and lets you jump to any of them. A show-tab step that isn't
// listed (the per-format questions) lands in Content.
export const WIZARD_CHAPTERS: { id: string; label: string; ids: string[] }[] = [
  { id: "basics", label: "The basics", ids: ["title", "host_count", "format", "about"] },
  { id: "audience", label: "Audience", ids: ["audience", "whos_going", "takeaway", "where", "where_detail", "when_period"] },
  { id: "content", label: "Content", ids: ["topics", "numbers", "cite_sources"] },
  { id: "style", label: "Sound & style", ids: ["tone", "serious", "pov", "explicit", "graphic", "depth", "knowledge", "humor", "speech_speed"] },
  { id: "episodes", label: "Episodes", ids: ["length", "second_person", "say_date", "cadence", "air_day", "air_days", "schedule_time"] },
  { id: "final", label: "Final touches", ids: ["important", "rules", "tricky_words", "anything_show"] },
  { id: "hosts", label: "Hosts", ids: [] },
];

export interface WizardDraft {
  title: string;
  host_count: 1 | 2;
  format: string;
  // All other answers live here, keyed by step id. For `multi` the value is
  // the picked choices joined with " · " (same separator the spec shows).
  answers: Record<string, string>;
}

export const EMPTY_WIZARD: WizardDraft = { title: "", host_count: 1, format: "", answers: { preview: "yes" } };

const isFormat = (d: WizardDraft, ...ids: string[]) => ids.includes(d.format);

export const HOST_ROLE_NAMED = "A host with a name";
export const HOST_ROLE_NARRATOR = "A narrator, no name";
// The name saved for an unnamed one-host show. It never reaches the script:
// one-host scripts have no speaker labels, and the plan tells the writer the
// host has no name.
export const NARRATOR_NAME = "Narrator";

// A one-host show whose host has no name: picked "narrator", or left the name blank.
export function isNarrator(d: WizardDraft): boolean {
  if (d.host_count === 2) return false;
  return d.answers.host1_role === HOST_ROLE_NARRATOR || !(d.answers.host1_name ?? "").trim();
}

export const WIZARD_STEPS: WizardStep[] = [
  // --- Screen 1: the identity of the show ---
  { id: "title", type: "text", required: true, question: "What's your show called?", help: "You can change it later.", placeholder: "e.g. Sunday Morning Markets" },
  { id: "host_count", type: "choice", question: "How many hosts?", help: "One is simpler; two sound like a conversation.", choices: ["One host", "Two hosts"] },
  { id: "format", type: "choice", question: "What kind of show?", help: "Pick what's closest. You can change it later.", choices: SHOW_FORMATS.map((f) => f.label) },

  // --- Content: what the show is ---
  { id: "about", type: "textarea", question: "What's it about, in one sentence?", placeholder: "e.g. A daily rundown of what moved the stock market.", section: "About the show" },
  { id: "audience", type: "text", question: "Who's it for?", placeholder: "e.g. Casual investors who don't watch the market all day", section: "Who it's for" },
  // "Who's going" — from testing John's show (Nov 25): episodes are often for
  // a specific group (a family trip, a team outing). Names let the host talk
  // to the people who'll actually be there.
  {
    id: "whos_going",
    type: "textarea",
    question: "Who's going?",
    help: "If it's for certain people, like your family or your team, list them. The host can talk to them by name. Skip it if the show is for anyone.",
    placeholder: "e.g. Me, Sarah, and the kids: Ava (8) and Leo (5)",
    section: "Who's going",
  },

  // #6 — pick a couple, conflicting choices gray out.
  {
    id: "takeaway",
    type: "multi",
    question: "What should listeners get out of it?",
    help: "Pick up to two. Some choices will gray out if they'd fight with your first pick.",
    choices: ["Stay informed", "Learn something", "Laugh", "A good story", "Relax", "Get fired up"],
    maxPicks: 2,
    // Humour fights with getting informed and with relaxing; being fired-up fights with relaxing.
    conflicts: [["Laugh", "Stay informed"], ["Laugh", "A good story"], ["Relax", "Get fired up"]],
    section: "What listeners get",
  },

  // #7 — world / country / state / city / zip code.
  {
    id: "where",
    type: "choice",
    question: "Where in the world?",
    help: "Only if it matters.",
    choices: ["Worldwide", "USA", "A state (type it below)", "A city (type it below)", "A ZIP code (type it below)", "Doesn't apply"],
    section: "Setting",
  },
  // Free-text follow-up for the state/city/ZIP picks.
  { id: "where_detail", type: "text", question: "Which state, city or ZIP?", placeholder: "e.g. Michigan, or Detroit, or 48201", when: (d) => /state|city|ZIP/i.test(d.answers.where || ""), section: "Setting" },

  // #8 — month, daily.
  {
    id: "when_period",
    type: "choice",
    question: "What time period?",
    help: "Only if it matters.",
    choices: ["Daily (today's news)", "This week", "This month", "History", "Timeless"],
    section: "Setting",
  },

  // #9/#10 — merged "always cover" + "never touch" into one multi-select
  // "Topics to include". Not picking a chip = don't cover (transcript, Nov 25).
  {
    id: "topics",
    type: "multi",
    question: "Topics to include",
    help: "Tap every topic you want covered. Leave the rest off — they won't be covered.",
    choices: ["Politics", "Sports", "Religion", "Investments", "Weather", "Business / Financial", "Tech", "Science", "Music / Entertainment"],
    section: "Topics",
  },

  // --- Voice & feel ---
  { id: "tone", type: "text", question: "How should it sound?", placeholder: "e.g. Casual and funny, like two friends talking", section: "Voice & style" },
  { id: "serious", type: "scale", question: "How serious?", min: 1, max: 5, minLabel: "Playful", maxLabel: "Serious", section: "Voice & style" },

  // #12 — point of view. Per transcript Matt and jimmy dropped the vague
  // "Has opinions" option and kept Neutral / Both sides / Leans L / Leans R.
  {
    id: "pov",
    type: "choice",
    question: "Point of view",
    choices: ["Neutral", "Both sides", "Leans left", "Leans right"],
    section: "Voice & style",
  },

  { id: "explicit", type: "choice", question: "Clean or explicit?", choices: ["Family friendly", "Some mild language", "Explicit"], section: "Voice & style" },

  // #14 — scale → choice.
  {
    id: "graphic",
    type: "choice",
    question: "How graphic can it be?",
    help: "Detail about violence or gore.",
    choices: ["Keep it light", "Some detail", "Don't hold back"],
    when: (d) => isFormat(d, "truecrime"),
    section: "Voice & style",
  },
  // #15 — scale → choice.
  {
    id: "depth",
    type: "choice",
    question: "How deep?",
    choices: ["Quick overview", "Some detail", "Deep dive"],
    section: "Voice & style",
  },

  // #16 — wording from the transcript (jimmy flagged it to reword later).
  {
    id: "knowledge",
    type: "choice",
    question: "What do listeners already know?",
    help: "So the host doesn't over-explain basics.",
    choices: ["Nothing", "The basics", "A lot"],
    section: "Voice & style",
  },

  // --- Facts, sources ---
  // #17 — yes/no → choice.
  {
    id: "numbers",
    type: "choice",
    question: "Should the host use numbers and stats?",
    choices: ["Rarely", "When they help", "All of them"],
    section: "Facts & sources",
  },
  // #18 — yes/no → choice.
  {
    id: "cite_sources",
    type: "choice",
    question: "Say where facts come from?",
    help: "Like 'per AP' or 'according to Reuters'.",
    choices: ["Always", "Sometimes", "Never"],
    section: "Facts & sources",
  },
  // Follow-up: which sources, if any. Shown only when the owner wants
  // citations at all (Always or Sometimes). Leave blank = let NEON pick.
  {
    id: "cite_sources_which",
    type: "textarea",
    question: "Which sources should the host name?",
    help: "One per line. Leave blank and NEON picks from the look-up results.",
    placeholder: "AP\nReuters\nThe Commanders' official site",
    when: (d) => {
      const v = (d.answers.cite_sources || "").toLowerCase();
      return v === "always" || v === "sometimes";
    },
    section: "Facts & sources",
  },
  // #19 "True or made up?" — OUT (repetitive once topics drive source quality).

  // --- News-specific ---
  // #20 news_which — OUT (the topics multi-select covers it).
  // #21 — Matt pushed for a clickable 1–10 picker; the scale control already
  // renders exactly that.
  { id: "news_count", type: "scale", question: "How many stories per episode?", min: 1, max: 10, minLabel: "1", maxLabel: "10", when: (d) => isFormat(d, "news"), section: "News" },
  // #22 news_feelgood — OUT ("I hate the question", Matt).

  // --- Markets-specific ---
  // #23 — the six buckets Matt and jimmy landed on.
  {
    id: "markets_which",
    type: "multi",
    question: "Which markets?",
    help: "Pick all that apply.",
    choices: ["Indexes", "Commodities", "Crypto", "Bond market", "Real estate", "Stocks"],
    when: (d) => isFormat(d, "markets"),
    section: "Markets",
  },
  // #24 markets_other_idx — OUT (transcript: "stupid question, let's move on").
  { id: "markets_wl", type: "yesno", question: "Biggest winner and loser of the day?", when: (d) => isFormat(d, "markets"), section: "Markets" },

  // --- History-specific ---
  { id: "history_era", type: "text", question: "Which era?", placeholder: "e.g. 20th century, or ancient Rome", when: (d) => isFormat(d, "history"), section: "History" },
  { id: "history_where", type: "text", question: "Which part of the world?", placeholder: "e.g. North America, or global", when: (d) => isFormat(d, "history"), section: "History" },
  { id: "history_theme", type: "text", question: "A theme?", help: "Only if there is one.", placeholder: "e.g. Women rarely made history", when: (d) => isFormat(d, "history"), section: "History" },
  { id: "history_count", type: "choice", question: "One story or several per episode?", choices: ["One story", "A few short stories"], when: (d) => isFormat(d, "history"), section: "History" },

  // --- True crime ---
  { id: "crime_which", type: "text", question: "Which cases?", help: "Unsolved, serial, financial, local, your choice.", placeholder: "e.g. unsolved US cases from the last 30 years", when: (d) => isFormat(d, "truecrime"), section: "True crime" },
  { id: "crime_era", type: "text", question: "Which era?", placeholder: "e.g. 1970s to today", when: (d) => isFormat(d, "truecrime"), section: "True crime" },

  // --- Made-up story ---
  { id: "fiction_genre", type: "text", question: "What genre?", placeholder: "e.g. Noir, fantasy, sci-fi, slice-of-life", when: (d) => isFormat(d, "madeup"), section: "Made-up story" },
  { id: "fiction_shape", type: "choice", question: "One long story or a new one each time?", choices: ["One long story in chapters", "A new story every episode"], when: (d) => isFormat(d, "madeup"), section: "Made-up story" },
  { id: "fiction_recurring", type: "yesno", question: "Same main characters every time?", when: (d) => isFormat(d, "madeup"), section: "Made-up story" },

  // --- Banter / talk ---
  { id: "talk_age", type: "text", question: "What age is it for?", placeholder: "e.g. 25-45", when: (d) => isFormat(d, "talk"), section: "Banter" },
  { id: "talk_topics", type: "textarea", question: "What do the hosts talk about?", placeholder: "e.g. The week in tech news, plus whatever we've been watching", when: (d) => isFormat(d, "talk"), section: "Banter" },
  // #37 — yes/no (with a type-it follow-up if yes).
  { id: "talk_bits", type: "yesno", question: "Any running bits?", help: "A segment the show does every time.", when: (d) => isFormat(d, "talk"), section: "Banter" },
  { id: "talk_bits_which", type: "text", question: "What are the running bits?", placeholder: "e.g. 'Hot take of the week'", when: (d) => isFormat(d, "talk") && d.answers.talk_bits === "yes", section: "Banter" },

  // --- Episode shape — pared to the two spec "always on" bits plus length.
  // #39–44 (flow, teaser, open, close, signoff) are OUT for MVP: NEON opens
  // and closes every episode with a hardcoded plug. Length is asked again
  // (jimmy, Nov 26) — the writer honors the picked minutes.
  {
    id: "length",
    type: "choice",
    question: "How long is each episode?",
    // Tops out at about 30 (jimmy, Dec 24: "30 mins has never been achieved").
    help: "A rough target — the writer aims for this, actual length varies.",
    choices: ["About 5 minutes", "About 10 minutes", "About 20 minutes", "About 30 minutes"],
    section: "Episode shape",
  },
  { id: "second_person", type: "yesno", question: "Talk to the listener as 'you'?", section: "Episode shape" },
  { id: "say_date", type: "yesno", question: "Say today's date at the start?", section: "Episode shape" },

  // --- Schedule ---
  // Asked in the wizard again (jimmy, Dec 8: "there is no way to schedule your
  // show until after you created it"). No section: the schedule goes on the
  // show row (cadence, schedule_time), not into the writer's brief.
  // #49–52 (sources, reuse, pronunciations) stay out for MVP.
  {
    id: "cadence",
    type: "choice",
    question: "How often should new episodes come out?",
    help: "NEON makes them on its own. Pick Manually to only make one when you tap Generate. You can change it later.",
    choices: ["Manually", "Every day", "Weekdays only", "Once a week", "On days I pick", "Twice a week (Mon & Thu)", "Twice a day"],
    // Asked every time: a skipped answer used to quietly mean Manually.
    required: true,
  },
  {
    id: "air_day",
    type: "choice",
    question: "Which day of the week?",
    choices: WEEKDAYS,
    required: true,
    when: (d) => cadenceFromAnswer(d.answers.cadence) === "weekly",
  },
  // "On days I pick" (jimmy, Dec 15: users need to pick their own days, not
  // only our presets). Saved as cadence "days" with shows.air_days.
  {
    id: "air_days",
    type: "multi",
    question: "Which days should new episodes come out?",
    help: "Tap every day you want. Tap a day again to take it off.",
    choices: WEEKDAYS,
    required: true,
    when: (d) => cadenceFromAnswer(d.answers.cadence) === "days",
  },
  {
    id: "schedule_time",
    type: "time",
    question: "What time should they come out?",
    help: "Your time zone, 24-hour clock. Tap a time or type any minute, like 05:01.",
    choices: SCHEDULE_TIMES,
    when: (d) => cadenceFromAnswer(d.answers.cadence) !== "manual",
  },

  // --- Host persona ---
  // #54 host_age OUT (transcript: only ~3 canned voices in MVP, can't change age).
  // #60–63 OUT for MVP (inspired-by, catchphrases, never-say, backstory).

  // --- Two-host specifics (Host 2 tab) ---
  // One-tap hosts (jimmy + Matt, Nov 24): pick a ready-made host or build one.
  { id: "host2_preset", type: "host", question: "Who's the second host?", help: "Tap one to use them as they are. You can change anything later.", when: (d) => d.host_count === 2, tab: "host2", section: "Host 2" },
  { id: "host2_name", type: "text", question: "What's the second host's name?", placeholder: "e.g. Maya", maxLength: 40, required: true, when: (d) => d.host_count === 2, tab: "host2" },
  // #75 — add "Professional" and "Mentor / student" (transcript).
  {
    id: "hosts_dynamic",
    type: "choice",
    question: "How do the hosts work together?",
    choices: ["Banter", "One leads, one asks", "They debate", "Expert and beginner", "Mentor and student", "Professional"],
    when: (d) => d.host_count === 2,
    tab: "host2",
    section: "Hosts",
  },
  // #76 — "A lot" → "Often".
  {
    id: "hosts_disagree",
    type: "choice",
    question: "How often do they disagree?",
    choices: ["Never", "Sometimes", "Often"],
    when: (d) => d.host_count === 2,
    tab: "host2",
    section: "Hosts",
  },
  // #77 — repurposed: segment format.
  {
    id: "hosts_segments",
    type: "choice",
    question: "Segment format",
    help: "Hosts take segments one after the other, or talk through them together.",
    choices: ["Sequentially", "Conversationally"],
    when: (d) => d.host_count === 2,
    tab: "host2",
    section: "Hosts",
  },
  { id: "anything_host2", type: "textarea", question: "Anything else about host 2?", help: "Same as host 1 — backstory, voice, catchphrases.", placeholder: "e.g. Softer voice, asks the questions. Grew up listening to late-night radio.", maxLength: 5000, when: (d) => d.host_count === 2, tab: "host2", section: "Host 2" },

  // --- Humor ---
  { id: "humor", type: "scale", question: "How much humor?", min: 1, max: 5, minLabel: "None", maxLabel: "A lot", section: "Voice & style" },

  // --- Speech speed — a new one (jimmy, Nov 25).
  {
    id: "speech_speed",
    type: "choice",
    question: "How fast should they talk?",
    help: "Concise skips the fluff; the x2/x3 options cram more into the same minutes.",
    choices: ["Normal", "Concise", "Fast (about 2x)", "Very fast (about 3x)"],
    section: "Voice & style",
  },

  // --- Weight & rules ---
  { id: "important", type: "textarea", question: "What is most important to you about this show?", help: "The writer weighs this most. See 'What matters most' in the brief.", placeholder: "e.g. The family is safe, and everyone finishes already looking forward to Saturday." },
  { id: "rules", type: "textarea", question: "Any hard-line rules?", help: "Things the show must never do.", placeholder: "e.g. Never take a political side. Never share listener names." },

  // --- Tricky words (optional). Not part of the brief: ShowWizard turns it
  // into the show's tricky-words list (lib/pronounce parseTrickyWords).
  { id: "tricky_words", type: "textarea", question: "Any words the host might say wrong?", help: "Player names, short forms like RBI, or words like \"rebound\". One per line: word = how to say it. Not sure? Skip it, you can add these later.", placeholder: "e.g. rebound = REE-bound\nRBI = R B I", maxLength: 3000 },

  // --- End-of-tab free text (jimmy + Matt, Nov 25): up to 5,000 characters ---
  { id: "anything_show", type: "textarea", question: "Anything else about the show?", help: "A paragraph in your own words. Not a prompt — this is context NEON uses, the host won't read it out.", placeholder: "e.g. Stay unbiased. It's fine to say which way each party leans, but what I want to understand is the issue.", maxLength: 5000, section: "Anything else about the show" },

  // --- Host 1 tab ---
  // (The host2 steps — hosts_dynamic, hosts_disagree, hosts_segments,
  // anything_host2 — live earlier in this array and carry tab: "host2".)
  // One-tap hosts (jimmy + Matt, Nov 24): Sterling first, or build your own.
  { id: "host1_preset", type: "host", question: "Pick your host", help: "Tap one to use them as they are. You can change anything later.", tab: "host1", section: "Host 1" },
  // Host or narrator (jimmy, Dec 15): a one-host show can skip the name and
  // use an unnamed narrator instead. Two-host shows need names, because the
  // script labels each line with the speaker.
  {
    id: "host1_role",
    type: "choice",
    question: "A host with a name, or a narrator?",
    help: "A narrator just tells the story and never says a name.",
    choices: [HOST_ROLE_NAMED, HOST_ROLE_NARRATOR],
    when: (d) => d.host_count !== 2,
    tab: "host1",
  },
  {
    id: "host1_name",
    type: "text",
    question: "What's your host's name?",
    help: "Skip it and the host stays unnamed, like a narrator.",
    placeholder: "e.g. Maya",
    maxLength: 40,
    // Only a two-host show needs it (lines are labeled by name).
    required: true,
    when: (d) => d.host_count === 2 || d.answers.host1_role !== HOST_ROLE_NARRATOR,
    tab: "host1",
  },
  { id: "anything_host1", type: "textarea", question: "Anything else about host 1?", help: "Backstory, voice tweaks, a catchphrase — anything the writer should know.", placeholder: "e.g. Grew up in Detroit, finance background, dry wit. Loves a short pause for effect.", maxLength: 5000, tab: "host1", section: "Host 1" },
];

// The "host" step's value: a HOST_PRESETS id, or CUSTOM_HOST to build one.
// (HOST_ROLE_* are hoisted consts used by the host1_role step above.)
export const CUSTOM_HOST = "custom";

export function hostPreset(id: string | undefined): HostPreset | undefined {
  return id ? HOST_PRESETS.find((h) => h.id === id) : undefined;
}

// The host a wizard draft ends up with, for slot 1 or 2. Names are always user
// input; presets only provide a starting voice/persona.
export function wizardHost(draft: WizardDraft, slot: 1 | 2): { name: string; voice: string } {
  const a = draft.answers;
  const picked = a[`host${slot}_preset`];
  const preset = hostPreset(picked);
  const format = SHOW_FORMATS.find((f) => f.id === draft.format);
  const fallback = slot === 1 ? hostPreset(format?.defaultHostName?.toLowerCase()) ?? HOST_PRESETS[0] : undefined;
  const typed = draft.host_count === 2 || a.host1_role !== HOST_ROLE_NARRATOR ? a[`host${slot}_name`]?.trim() || "" : "";
  const name = typed || (slot === 1 && draft.host_count !== 2 ? NARRATOR_NAME : "");
  const voice = a[`host${slot}_voice`]?.trim() || preset?.voice || (slot === 1 ? fallback?.voice ?? "" : "");
  return { name, voice };
}

export function visibleSteps(draft: WizardDraft): WizardStep[] {
  return WIZARD_STEPS.filter((s) => !s.when || s.when(draft));
}

export type WizardChapter = (typeof WIZARD_CHAPTERS)[number];

function chapterOf(step: WizardStep): string {
  if (step.tab === "host1" || step.tab === "host2") return "hosts";
  return WIZARD_CHAPTERS.find((c) => c.ids.includes(step.id))?.id ?? "content";
}

// Visible steps grouped by chapter, in chapter order; Host 1's questions come
// before Host 2's, and Host 2 only shows for a two-host show.
export function wizardChapters(draft: WizardDraft): { chapter: WizardChapter; steps: WizardStep[] }[] {
  const steps = visibleSteps(draft).filter((s) => s.tab !== "host2" || draft.host_count === 2);
  const hostRank = (s: WizardStep) => (s.tab === "host2" ? 1 : 0);
  return WIZARD_CHAPTERS.map((chapter) => ({
    chapter,
    steps: steps.filter((s) => chapterOf(s) === chapter.id).sort((a, b) => hostRank(a) - hostRank(b)),
  })).filter((c) => c.steps.length);
}

// Position in the walk the owner actually sees: visible steps in tab order,
// so the counter never skips numbers or counts questions that won't be asked.
// The total only moves when a branching answer (format, host count) changes.
export function wizardProgress(draft: WizardDraft, stepId: string): { current: number; total: number } {
  const order = wizardChapters(draft).flatMap((c) => c.steps);
  const index = order.findIndex((step) => step.id === stepId);
  return { current: index >= 0 ? index + 1 : 1, total: Math.max(1, order.length) };
}

// Required questions still empty (e.g. a host name after "Skip ahead to
// review"). Create can't succeed until these are answered.
export function missingRequired(draft: WizardDraft): WizardStep[] {
  return wizardChapters(draft)
    .flatMap((c) => c.steps)
    .filter((s) => isRequired(s, draft) && !(s.id === "title" ? draft.title : draft.answers[s.id] ?? "").trim());
}

// A step's `required`, for this draft: the first host's name can be skipped
// on a one-host show (the host is then an unnamed narrator).
export function isRequired(step: WizardStep, draft: WizardDraft): boolean {
  if (step.id === "host1_name") return draft.host_count === 2;
  return Boolean(step.required);
}

// Complete answer preview for the review screen. Skipped and
// empty answers are left out.
export function reviewLines(draft: WizardDraft): { step: WizardStep; line: string }[] {
  const out: { step: WizardStep; line: string }[] = [];
  for (const step of visibleSteps(draft)) {
    const v = step.id === "title" ? draft.title : draft.answers[step.id];
    if (!v || !v.trim()) continue;
    out.push({ step, line: previewLine(step, v) });
  }
  return out;
}

function previewLine(step: WizardStep, v: string): string {
  const val = v.trim();
  if (step.type === "yesno") return val === "yes" ? "Yes" : "No";
  if (step.type === "scale") return `${val} out of ${step.max ?? 5}${step.maxLabel ? ` (${step.minLabel} → ${step.maxLabel})` : ""}`;
  if (step.type === "multi") return val;
  if (step.type === "host") return val === CUSTOM_HOST ? "Building my own" : hostPreset(val)?.label ?? val;
  // text / textarea / choice — keep the complete answer for review.
  return val;
}

// The owner's title is used as-is (jimmy, Nov 26: the N.E.O.N. prefix looked
// stupid in listings). We also strip a "N.E.O.N. -" dash-prefix if one slipped
// in from the old behavior, so edits of older shows come out clean. A title
// that just starts with "NEON" (no dash) is left alone.
export function brandedTitle(raw: string): string {
  return raw.replace(/^\s*N\.?\s*E\.?\s*O\.?\s*N\.?\s*[-–—]\s*/i, "").trim();
}

// Which choices on a `multi` step should be grayed out, given the current pick.
// A choice is grayed when:
//   - it is already picked (so can't be picked again), OR
//   - another picked choice is in the same `conflicts` set, OR
//   - the maxPicks cap is reached and this choice isn't already picked.
export function grayedChoices(step: WizardStep, picked: string[]): string[] {
  if (step.type !== "multi") return [];
  const out = new Set<string>();
  const sets = step.conflicts || [];
  const cap = step.maxPicks ?? Infinity;
  for (const choice of step.choices || []) {
    if (picked.includes(choice)) continue; // handled by the "selected" state, not gray
    if (picked.length >= cap) { out.add(choice); continue; }
    for (const set of sets) {
      if (set.includes(choice) && set.some((c) => picked.includes(c))) { out.add(choice); break; }
    }
  }
  return [...out];
}

// Multi-pick values are stored joined by " · ". Helpers to read and write.
const MULTI_SEP = " · ";
export function readMulti(v: string | undefined): string[] {
  if (!v) return [];
  return v.split(MULTI_SEP).map((s) => s.trim()).filter(Boolean);
}
export function writeMulti(picks: string[]): string {
  return picks.join(MULTI_SEP);
}

// Turns answers into the show brief body, grouped by section. The format
// comes first so the writer always sees it even when the content questions
// are skipped.
export function composeWizardBody(draft: WizardDraft): string {
  const parts: string[] = [];
  const formatLabel = SHOW_FORMATS.find((f) => f.id === draft.format)?.label;
  if (formatLabel) parts.push(`## Format\n${formatLabel}`);
  const bySection = new Map<string, string[]>();
  for (const step of visibleSteps(draft)) {
    if (!step.section) continue;
    const v = draft.answers[step.id];
    if (!v || !v.trim()) continue;
    const line = formatAnswer(step, v);
    if (!line) continue;
    const arr = bySection.get(step.section) ?? [];
    arr.push(line);
    bySection.set(step.section, arr);
  }
  for (const [section, lines] of bySection) parts.push(`## ${section}\n${lines.join("\n")}`);
  // "What matters most" and "Look up before each episode" keep the exact
  // headings the writer and look-up code read (lib/claude.ts, lib/research.ts).
  if (isNarrator(draft)) {
    parts.push("## Narrator\nThe host has no name. Never give them a name, and never have them introduce themselves by name.");
  }
  const imp = draft.answers.important?.trim();
  if (imp) parts.push(`## What matters most\n${imp}`);
  const rules = draft.answers.rules?.trim();
  if (rules) parts.push(`## Hard rules\n${rules}`);
  return parts.join("\n\n");
}

// The show plan Create will save: the owner's own edit from the review
// screen if they made one, otherwise the plan built from their answers.
export function wizardBrief(draft: WizardDraft): string {
  const edited = draft.answers[BRIEF_EDIT_KEY];
  return typeof edited === "string" ? edited.trim() : composeWizardBody(draft);
}
// Review-screen plan edits live in answers under these keys. BRIEF_BASE_KEY
// is the plan built from the answers at the moment editing started, so the
// review screen can tell when answers changed after the edit.
export const BRIEF_EDIT_KEY = "brief_edit";
export const BRIEF_BASE_KEY = "brief_base";

function formatAnswer(step: WizardStep, v: string): string {
  const val = v.trim();
  if (step.type === "yesno") return `- ${step.question} ${val === "yes" ? "Yes" : "No"}`;
  if (step.type === "scale") return `- ${step.question} ${val}/${step.max ?? 5}${step.maxLabel ? ` (${step.minLabel} to ${step.maxLabel})` : ""}`;
  if (step.type === "multi") return `- ${step.question} ${val}`;
  if (step.type === "host") {
    return hostPreset(val)?.persona ?? "";
  }
  // Most text answers drop the question and read as a short paragraph.
  if (step.type === "textarea") return val;
  return `- ${step.question} ${val}`;
}

// An episode-length answer like "About 10 minutes" → 10. Brought back after
// jimmy flagged that the length question was missing (Nov 26) — a skipped
// step still falls back to 10 minutes so Create never breaks.
export function minutesFromLengthAnswer(ans: string | undefined, fallback = 10): number {
  if (!ans) return fallback;
  const m = /(\d+)/.exec(ans);
  return m ? Number(m[1]) : fallback;
}

// The wizard's "How often?" answer as a stored cadence. Also used by
// ShowSpecForm's parser; manual is the safe default for no answer.
const CADENCE_MAP: Record<string, string> = {
  "Twice a day": "twice_daily",
  "Every day": "daily",
  "Weekdays only": "weekdays",
  "Twice a week": "twice_weekly",
  "Twice a week (Mon & Thu)": "twice_weekly",
  "Once a week": "weekly",
  "On days I pick": "days",
  "Manually": "manual",
};
export function cadenceFromAnswer(ans: string | undefined): string {
  return (ans && CADENCE_MAP[ans]) || "manual";
}

// A picked weekday ("Tuesday") as an ISO weekday (2), or null.
export function weekdayFromAnswer(ans: string | undefined): number | null {
  const i = WEEKDAYS.indexOf((ans ?? "").trim());
  return i >= 0 ? i + 1 : null;
}

// The picked days ("Monday · Friday") as sorted ISO weekdays ([1, 5]).
export function weekdaysFromAnswer(ans: string | undefined): number[] {
  return readMulti(ans)
    .map((d) => WEEKDAYS.indexOf(d) + 1)
    .filter((n) => n > 0)
    .sort((a, b) => a - b);
}

// "5:01", "05:01" or "17:30" as HH:MM, or "" if it isn't a real time.
export function cleanScheduleTime(ans: string | undefined): string {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(ans ?? "");
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

// The format id for a picked format label ("News" → "news").
export function formatIdFromLabel(label: string | undefined): string {
  return SHOW_FORMATS.find((f) => f.label === label)?.id ?? "";
}
