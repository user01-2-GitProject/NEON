// Every stock voice NEON knows about, from five sources:
//   - "openai": hosted OpenAI voices (paid, needs the key in Settings → Voice).
//     Ids are the bare names ("onyx"), so older shows keep working.
//   - "edge":   free Microsoft Edge read-aloud voices. No key, no account.
//     Ids look like "edge:en-GB-RyanNeural".
//   - "kokoro": free Kokoro voices on your own computer (Kokoro-FastAPI at
//     LOCAL_TTS_URL). Ids look like "kokoro:bm_george".
//   - "fish":   Fish Audio voices (paid, needs a Fish Audio key). The catalog
//     is Fish's whole public voice library, fetched live by lib/fish.ts —
//     too big and too changeable to hardcode here. Ids look like
//     "fish:<fish-model-id>", the id Fish's API calls a reference_id.
//   - "assemblyai": AssemblyAI voices (paid, needs an AssemblyAI key). Their
//     catalog is in the AssemblyAI dashboard; ASSEMBLYAI_VOICES is the starter
//     set. Ids look like "assemblyai:aai-kyla", AssemblyAI's library slug.
//   - "elevenlabs": ElevenLabs voices (paid, needs an ElevenLabs key).
//     ELEVENLABS_VOICES is a starter set of their default voices. Ids look
//     like "elevenlabs:<voice_id>".
// lib/tts.ts routes each episode by the id's prefix, so one show can use a
// free voice while another uses OpenAI. Labels are what a non-technical
// owner sees, so "Which one is onyx?" is answered without a preview button.
// This file must stay import-free (the wizard and tests both load it).

export interface VoiceOption {
  id: string;
  label: string;
}

// Where a user creates their own Fish Audio API key: Fish's docs send you to
// their Get Started page ("Get your API key", one click, free account).
export const FISH_GET_KEY_URL = "https://fish.audio/app/developers/get-started/";

/** NEON's ElevenLabs affiliate link. */
export const ELEVENLABS_SIGNUP_URL = "https://try.elevenlabs.io/ifug6cs4fi2u";

export const OPENAI_VOICE_OPTIONS: VoiceOption[] = [
  { id: "alloy", label: "Alloy - neutral, friendly" },
  { id: "ash", label: "Ash - warm, grounded" },
  { id: "ballad", label: "Ballad - rich, storyteller" },
  { id: "coral", label: "Coral - warm, upbeat (woman)" },
  { id: "echo", label: "Echo - calm, measured" },
  { id: "fable", label: "Fable - soft, British" },
  { id: "nova", label: "Nova - bright, lively (woman)" },
  { id: "onyx", label: "Onyx - deep, authoritative" },
  { id: "sage", label: "Sage - thoughtful, teacherly" },
  { id: "shimmer", label: "Shimmer - clear, cheerful (woman)" },
  { id: "verse", label: "Verse - expressive, dynamic" },
];

// Common IANA time zones for the picker. Any other zone can still be typed
// in; the <datalist> is a hint, not a limit.
export const TIMEZONE_OPTIONS: string[] = [
  "America/New_York",
  "America/Detroit",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "America/Toronto",
  "America/Mexico_City",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Stockholm",
  "Europe/Athens",
  "Africa/Johannesburg",
  "Asia/Jerusalem",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Australia/Melbourne",
  "Australia/Perth",
  "Pacific/Auckland",
  "UTC",
];

// --- Free voices ------------------------------------------------------------

export type VoiceSource = "openai" | "edge" | "kokoro" | "fish" | "assemblyai" | "elevenlabs";

export interface CatalogVoice {
  id: string;
  label: string;
  source: VoiceSource;
  free: boolean;
  gender: "man" | "woman";
  accent: string;
}

const edge = (name: string, label: string, gender: "man" | "woman", accent: string): CatalogVoice => ({
  id: `edge:${name}`,
  label,
  source: "edge",
  free: true,
  gender,
  accent,
});
const kokoro = (name: string, label: string, gender: "man" | "woman", accent: string): CatalogVoice => ({
  id: `kokoro:${name}`,
  label,
  source: "kokoro",
  free: true,
  gender,
  accent,
});

// AssemblyAI voices (assemblyai.com/docs/tts/voices). Their catalog is in the
// AssemblyAI dashboard, so this is just the starter set the docs recommend;
// any other voice still works by typing its slug in Settings → Voice.
const assemblyai = (slug: string, label: string, gender: "man" | "woman", accent: string): CatalogVoice => ({
  id: `assemblyai:${slug}`,
  label,
  source: "assemblyai",
  free: false,
  gender,
  accent,
});

const elevenlabs = (voiceId: string, label: string, gender: "man" | "woman", accent: string): CatalogVoice => ({
  id: `elevenlabs:${voiceId}`,
  label,
  source: "elevenlabs",
  free: false,
  gender,
  accent,
});

// ElevenLabs "Infinity" voices. Their old Default voices (Sarah, George…)
// stop working on Dec 31, 2026; these are ElevenLabs' suggested replacements
// (elevenlabs.io/docs/help-center/product/voices/my-voices/what-are-default-voices).
export const ELEVENLABS_VOICES: CatalogVoice[] = [
  elevenlabs("gOupLcAkjEnguROwi4oS", "Darian - American man, warm storyteller", "man", "American"),
  elevenlabs("6WwXjDDEMyNmFG95zycZ", "Eldrin - British man, crisp baritone", "man", "British"),
  elevenlabs("8dEUmyPMdDdK91vboYih", "Sawyer - American man, late-night storyteller", "man", "American"),
  elevenlabs("AaOhDHYJ1XLZk74lXhdE", "Caleb - American man, trusted guide", "man", "American"),
  elevenlabs("fnYMz3F5gMEDGMWcH1ex", "Finley - British man, articulate anchor", "man", "British"),
  elevenlabs("jSuBIjxMKhqIfb0wCK1F", "Baxter - Australian man, dry and calm", "man", "Australian"),
  elevenlabs("FrS6cKLB1wg4WYgPa9GW", "Wyatt - American man, seasoned mentor", "man", "American"),
  elevenlabs("ktkP7Nsj67dw2zcplQYt", "Lawrence - American man, bright and informative", "man", "American"),
  elevenlabs("OZ0L6eISlOejga3XjDFt", "Talia - American woman, warm and soft", "woman", "American"),
  elevenlabs("WQP7cQUF5aAS6Axh5yaa", "Elara - American woman, crisp narrator", "woman", "American"),
  elevenlabs("BFd5oBc2DDna33pSi4Gf", "Alicia - British woman, polished anchor", "woman", "British"),
  elevenlabs("22N9cF8z0o7y23njdyaY", "Florence - British woman, atmospheric storyteller", "woman", "British"),
  elevenlabs("g7LVvkPWALzPxOQbF6OE", "Jade - American woman, upbeat and natural", "woman", "American"),
  elevenlabs("QtY3JBOUKEB5xzrRfOKc", "Maisie - American woman, friendly and casual", "woman", "American"),
  elevenlabs("dvbL7qkNGZY1IqPGZAjM", "Elowen - American woman, upbeat narrator", "woman", "American"),
];

export const ASSEMBLYAI_VOICES: CatalogVoice[] = [
  assemblyai("aai-kyla", "Kyla - American woman, the default voice", "woman", "American"),
  assemblyai("aai-montgomery", "Montgomery - older American man, deep and calm", "man", "American"),
  assemblyai("aai-selena", "Selena - young American woman, warm and clear", "woman", "American"),
  assemblyai("aai-wallace", "Wallace - middle-aged man, breathy and measured", "man", "British"),
  assemblyai("aai-charlotte", "Charlotte - older American woman, storytelling", "woman", "American"),
  assemblyai("aai-arno", "Arno - older American man, raspy and fast", "man", "American"),
  assemblyai("aai-brayden", "Brayden - young Irish man, energetic", "man", "Irish"),
  assemblyai("aai-darla", "Darla - middle-aged American woman, polished", "woman", "American"),
  assemblyai("aai-gregorio", "Gregorio - American man, deep and warm", "man", "American"),
  assemblyai("aai-hoyt", "Hoyt - older British man, theatrical", "man", "British"),
  assemblyai("aai-irwin", "Irwin - older American man, resonant", "man", "American"),
  assemblyai("aai-kendra", "Kendra - young American woman, deep and steady", "woman", "American"),
  assemblyai("aai-nancy", "Nancy - British woman, crisp and measured", "woman", "British"),
  assemblyai("aai-peter", "Peter - American man, even and clear", "man", "American"),
];

// 25 English Microsoft Edge voices: a spread of accents, ages and moods.
export const EDGE_VOICES: CatalogVoice[] = [
  edge("en-GB-RyanNeural", "Ryan - British man, newsreader", "man", "British"),
  edge("en-GB-ThomasNeural", "Thomas - British man, warm, bookish", "man", "British"),
  edge("en-GB-SoniaNeural", "Sonia - British woman, crisp", "woman", "British"),
  edge("en-GB-LibbyNeural", "Libby - British woman, friendly", "woman", "British"),
  edge("en-US-AndrewNeural", "Andrew - American man, warm, easy", "man", "American"),
  edge("en-US-BrianNeural", "Brian - American man, casual, upbeat", "man", "American"),
  edge("en-US-ChristopherNeural", "Christopher - American man, deep, serious", "man", "American"),
  edge("en-US-GuyNeural", "Guy - American man, radio announcer", "man", "American"),
  edge("en-US-EricNeural", "Eric - American man, calm, plain", "man", "American"),
  edge("en-US-RogerNeural", "Roger - American man, older, steady", "man", "American"),
  edge("en-US-SteffanNeural", "Steffan - American man, clear, smooth", "man", "American"),
  edge("en-US-AvaNeural", "Ava - American woman, warm, bright", "woman", "American"),
  edge("en-US-EmmaNeural", "Emma - American woman, cheerful", "woman", "American"),
  edge("en-US-JennyNeural", "Jenny - American woman, friendly", "woman", "American"),
  edge("en-US-AriaNeural", "Aria - American woman, confident", "woman", "American"),
  edge("en-US-MichelleNeural", "Michelle - American woman, calm", "woman", "American"),
  edge("en-AU-WilliamNeural", "William - Australian man", "man", "Australian"),
  edge("en-AU-NatashaNeural", "Natasha - Australian woman", "woman", "Australian"),
  edge("en-IE-ConnorNeural", "Connor - Irish man", "man", "Irish"),
  edge("en-IE-EmilyNeural", "Emily - Irish woman", "woman", "Irish"),
  edge("en-CA-LiamNeural", "Liam - Canadian man", "man", "Canadian"),
  edge("en-CA-ClaraNeural", "Clara - Canadian woman", "woman", "Canadian"),
  edge("en-IN-PrabhatNeural", "Prabhat - Indian man", "man", "Indian"),
  edge("en-IN-NeerjaNeural", "Neerja - Indian woman", "woman", "Indian"),
  edge("en-ZA-LukeNeural", "Luke - South African man", "man", "South African"),
];

// Kokoro's English voices (Kokoro-FastAPI names). Only listed when the app
// can reach a local voice server (LOCAL_TTS_URL).
export const KOKORO_VOICES: CatalogVoice[] = [
  kokoro("bm_george", "George - British man, distinguished", "man", "British"),
  kokoro("bm_lewis", "Lewis - British man, deep", "man", "British"),
  kokoro("bm_fable", "Fable - British man, storyteller", "man", "British"),
  kokoro("bf_emma", "Emma - British woman, warm", "woman", "British"),
  kokoro("bf_isabella", "Isabella - British woman, poised", "woman", "British"),
  kokoro("am_michael", "Michael - American man, steady", "man", "American"),
  kokoro("am_adam", "Adam - American man, deep", "man", "American"),
  kokoro("am_fenrir", "Fenrir - American man, bold", "man", "American"),
  kokoro("am_puck", "Puck - American man, playful", "man", "American"),
  kokoro("af_heart", "Heart - American woman, warm", "woman", "American"),
  kokoro("af_bella", "Bella - American woman, lively", "woman", "American"),
  kokoro("af_nicole", "Nicole - American woman, soft, close", "woman", "American"),
  kokoro("af_sarah", "Sarah - American woman, clear", "woman", "American"),
];

const OPENAI_GENDER: Record<string, "man" | "woman"> = { coral: "woman", nova: "woman", shimmer: "woman", sage: "woman" };
export const OPENAI_CATALOG: CatalogVoice[] = OPENAI_VOICE_OPTIONS.map((v) => ({
  id: v.id,
  label: v.label,
  source: "openai",
  free: false,
  gender: OPENAI_GENDER[v.id] ?? "man",
  accent: v.id === "fable" ? "British" : "American",
}));

// Free voices first: they cost nothing to try. Labels intentionally avoid
// engine and character names; ids remain stable for storage and TTS routing.
const RAW_VOICE_CATALOG: CatalogVoice[] = [...EDGE_VOICES, ...KOKORO_VOICES, ...OPENAI_CATALOG, ...ASSEMBLYAI_VOICES, ...ELEVENLABS_VOICES];
const voiceGroupCounts = new Map<string, number>();
export const VOICE_CATALOG: CatalogVoice[] = RAW_VOICE_CATALOG.map((voice) => {
  const group = `${voice.accent} ${voice.gender === "man" ? "male" : "female"}`;
  const number = (voiceGroupCounts.get(group) ?? 0) + 1;
  voiceGroupCounts.set(group, number);
  return { ...voice, label: `${group} ${number}` };
});

// The free voice a show falls back to when no voice is set and the app's
// voice setting is "Free voices".
export const DEFAULT_EDGE_VOICE = "en-US-AndrewNeural";

// Which engine a show's voice id belongs to. Bare Edge names
// ("en-GB-RyanNeural") count as Edge too, so a pasted name just works.
export function voiceSource(voiceId: string | null | undefined): VoiceSource | null {
  const v = (voiceId || "").trim();
  if (!v) return null;
  if (/^edge:/i.test(v) || /^[a-z]{2,3}-[A-Z]{2}-\w+Neural$/.test(v)) return "edge";
  if (/^kokoro:/i.test(v)) return "kokoro";
  if (/^fish:/i.test(v)) return "fish";
  if (/^assemblyai:/i.test(v)) return "assemblyai";
  if (/^elevenlabs:/i.test(v)) return "elevenlabs";
  if (/^openai:/i.test(v)) return "openai";
  if (OPENAI_VOICE_OPTIONS.some((o) => o.id === v.toLowerCase())) return "openai";
  return null; // a local cloned-voice name, or something we don't know
}

export type VoicePlan = "free" | "lights" | "glow";

export const VOICE_PLAN_NAMES: Record<VoicePlan, string> = { free: "Free", lights: "NEON Lights", glow: "NEON Glow" };

// NEON Lights ($1) voices: a hand-picked set of paid voices, half men and half
// women. This is only the starting list; an owner can replace it without a
// deploy by saving a JSON array of voice ids in app_settings under
// LIGHTS_VOICES_SETTING (see lightsVoicesFrom). Every other paid voice needs
// NEON Glow; free voices need no plan.
export const LIGHTS_VOICES_SETTING = "lights_voices";
// jimmy's rule (Dec 15): 3 men and 3 women from each paid provider, none
// already used by a NEON show.
export const DEFAULT_LIGHTS_VOICES: readonly string[] = [
  // OpenAI
  "onyx", "echo", "fable", "nova", "coral", "shimmer",
  // AssemblyAI (Montgomery and Hipolito are already on shows)
  "assemblyai:aai-peter", "assemblyai:aai-gregorio", "assemblyai:aai-brayden",
  "assemblyai:aai-kyla", "assemblyai:aai-selena", "assemblyai:aai-darla",
  // ElevenLabs
  "elevenlabs:gOupLcAkjEnguROwi4oS", "elevenlabs:6WwXjDDEMyNmFG95zycZ", "elevenlabs:8dEUmyPMdDdK91vboYih",
  "elevenlabs:OZ0L6eISlOejga3XjDFt", "elevenlabs:BFd5oBc2DDna33pSi4Gf", "elevenlabs:22N9cF8z0o7y23njdyaY",
];

/** Reads the owner's saved Lights list; falls back to the default when unset or unreadable. */
export function lightsVoicesFrom(value: string | null | undefined): readonly string[] {
  if (!value) return DEFAULT_LIGHTS_VOICES;
  try {
    const list = JSON.parse(value);
    if (Array.isArray(list) && list.every((v) => typeof v === "string")) return list.map((v) => v.trim()).filter(Boolean);
  } catch {
    // fall through
  }
  return DEFAULT_LIGHTS_VOICES;
}

// One canonical form per voice, so "openai:onyx" and "onyx" match, and so do
// "edge:en-GB-RyanNeural" and "en-GB-RyanNeural".
function voiceKey(voiceId: string): string {
  const source = voiceSource(voiceId);
  return `${source ?? "other"}:${voiceName(voiceId).toLowerCase()}`;
}

/** True when both ids name the same voice. */
export function sameVoice(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a?.trim() || !b?.trim()) return false;
  return voiceKey(a) === voiceKey(b);
}

// Voices that belong to one show only. Nobody else can pick them, and the
// voice engine refuses to read them for any other show. Keyed by voice id,
// valued by the show ids allowed to use it.
export const RESERVED_VOICES: Readonly<Record<string, readonly string[]>> = {
  // jimmy's "You Play To Win the Game".
  "assemblyai:aai-hipolito": ["e53d2f70-7613-4b0c-bbf9-c119381c6d4b"],
};

/** The show ids a reserved voice is kept for, or null when anyone may use it. */
export function reservedFor(voiceId: string | null | undefined): readonly string[] | null {
  if (!voiceId?.trim()) return null;
  const hit = Object.keys(RESERVED_VOICES).find((id) => sameVoice(id, voiceId));
  return hit ? RESERVED_VOICES[hit] : null;
}

/** May this show use this voice? Always yes, unless the voice is reserved for other shows. */
export function voiceAllowedForShow(voiceId: string | null | undefined, showId: string | null | undefined): boolean {
  const shows = reservedFor(voiceId);
  return !shows || Boolean(showId && shows.includes(showId));
}

/**
 * The cheapest plan that can use this voice. A personal key covers only its
 * own provider. Paid voices on the Lights list need NEON Lights; the rest
 * need NEON Glow.
 */
export function voicePlanNeeded(
  voiceId: string | null | undefined,
  personal: Partial<Record<VoiceSource, boolean>> = {},
  lightsVoices: readonly string[] = DEFAULT_LIGHTS_VOICES,
): VoicePlan {
  const source = voiceSource(voiceId);
  if (source && personal[source]) return "free";
  if (source === "fish" || source === "openai" || source === "assemblyai" || source === "elevenlabs") {
    return lightsVoices.some((id) => sameVoice(id, voiceId)) ? "lights" : "glow";
  }
  return "free";
}

/** Men first, then women, for pickers that group voices by type. */
export const VOICE_GENDERS: { id: "man" | "woman"; label: string }[] = [
  { id: "man", label: "Men" },
  { id: "woman", label: "Women" },
];

export function planCovers(plan: VoicePlan, needed: VoicePlan): boolean {
  const rank: Record<VoicePlan, number> = { free: 0, lights: 1, glow: 2 };
  return rank[plan] >= rank[needed];
}

/** The engine's own voice name: "edge:en-GB-RyanNeural" → "en-GB-RyanNeural". */
export function voiceName(voiceId: string): string {
  return voiceId.trim().replace(/^(edge|kokoro|fish|assemblyai|elevenlabs|openai):/i, "");
}

/** Friendly label for any voice id, for review screens and show pages. */
export function voiceLabel(voiceId: string | null | undefined): string {
  const v = (voiceId || "").trim();
  if (!v) return "Default voice";
  // A show's own cloned voice (lib/voice-clones.ts); the Voices panel names it.
  if (/^clone:/i.test(v)) return "Cloned voice";
  // Fish voices live in Fish's library, not the static catalog; their real
  // names come from /api/voices. Here the honest generic label will do.
  if (/^fish:/i.test(v)) return "Fish Audio voice";
  return VOICE_CATALOG.find((c) => c.id === v || c.id === `edge:${v}`)?.label ?? "Custom voice";
}

// --- One-tap hosts -----------------------------------------------------------

// Ready-made hosts to pick from. Each sets the host's name, a free voice and
// a short persona the writer reads; the owner can still change any of it.
// Sterling is first: the worked example is "Sterling Reads the News".
export interface HostPreset {
  id: string;
  label: string;
  name: string;
  voice: string;
  blurb: string;
  persona: string;
}

const RAW_HOST_PRESETS: HostPreset[] = [
  {
    id: "sterling",
    label: "Sterling - British newsreader, calm, unbiased",
    name: "Sterling",
    voice: "edge:en-GB-RyanNeural",
    blurb: "British man. Calm, polished, never takes sides.",
    persona: "Sterling is a British male newsreader: calm, polished and strictly unbiased. Measured pace, dry understatement, never editorializes.",
  },
  {
    id: "ellen",
    label: "Ellen - warm, friendly",
    name: "Ellen",
    voice: "edge:en-US-AvaNeural",
    blurb: "American woman. Warm, chatty, makes you feel at home.",
    persona: "Ellen is a warm, friendly American host who talks to listeners like old friends and laughs easily.",
  },
  {
    id: "charles",
    label: "Charles - deep, serious",
    name: "Charles",
    voice: "edge:en-US-ChristopherNeural",
    blurb: "American man. Deep voice, serious, great for true crime.",
    persona: "Charles is a deep-voiced, serious American narrator. Careful with facts, builds tension slowly, respectful to victims.",
  },
  {
    id: "nora",
    label: "Nora - bright, lively",
    name: "Nora",
    voice: "edge:en-US-EmmaNeural",
    blurb: "American woman. Bright, upbeat, quick.",
    persona: "Nora is a bright, lively American host: upbeat, curious and quick, with a light sense of humor.",
  },
  {
    id: "arthur",
    label: "Arthur - British, bookish",
    name: "Arthur",
    voice: "edge:en-GB-ThomasNeural",
    blurb: "British man. Warm storyteller, loves history.",
    persona: "Arthur is a warm, bookish British storyteller who loves history and the small human details in it.",
  },
  {
    id: "maeve",
    label: "Maeve - Irish, witty",
    name: "Maeve",
    voice: "edge:en-IE-EmilyNeural",
    blurb: "Irish woman. Witty, warm, a great co-host.",
    persona: "Maeve is a witty, warm Irish host who teases gently and keeps the conversation moving.",
  },
  {
    id: "jack",
    label: "Jack - Aussie, laid back",
    name: "Jack",
    voice: "edge:en-AU-WilliamNeural",
    blurb: "Australian man. Laid back, funny, plain-spoken.",
    persona: "Jack is a laid-back, plain-spoken Australian host with a dry sense of humor.",
  },
  {
    id: "sage",
    label: "Sage - thoughtful, teacherly",
    name: "Sage",
    voice: "edge:en-US-MichelleNeural",
    blurb: "American woman. Calm teacher, explains things simply.",
    persona: "Sage is a calm, thoughtful American host who explains hard things simply, like a favorite teacher.",
  },
];

export const HOST_PRESETS: HostPreset[] = RAW_HOST_PRESETS.map((preset) => ({
  ...preset,
  name: "",
  label: voiceLabel(preset.voice),
  persona: preset.persona.replaceAll(preset.name, "The host"),
}));
