// Every stock voice NEON knows about, from five sources:
//   - "openai": hosted OpenAI voices (paid, needs the key in Settings → Voice).
//     Ids are the bare names ("onyx"), so older shows keep working.
//   - "edge":   free Microsoft Edge read-aloud voices. No key, no account.
//     Ids look like "edge:en-GB-RyanNeural".
//   - "kokoro": free Kokoro voices (lib/kokoro.ts), within a daily limit for
//     the whole site. Ids look like "kokoro:bm_george".
//   - "pocket": voices NEON's own machines read (lib/machine-jobs.ts), a whole
//     episode at a time. Ids look like "pocket:bookworm".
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

export type VoiceSource = "openai" | "edge" | "kokoro" | "pocket" | "fish" | "assemblyai" | "elevenlabs";

export interface CatalogVoice {
  id: string;
  label: string;
  source: VoiceSource;
  free: boolean;
  /** Left out when nobody says: a volunteer's recording comes without it. */
  gender?: "man" | "woman";
  accent: string;
  /** How it sounds, a word or two at a time: ["deep", "serious"]. */
  sounds?: string[];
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

// Kokoro's English voices. Only offered while they are open (kokoroOpen in
// lib/kokoro.ts).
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

/** A voice NEON's own machines read with Kyutai's Pocket TTS. The part after
 * "pocket:" is the voice file's name on the machine. */
export interface MachineVoice extends CatalogVoice {
  /** The Microsoft voice that reads when no machine can. */
  standIn: string;
}
// Each is made from a recording in huggingface.co/kyutai/tts-voices that may be
// used commercially: most are CC0, the rest CC BY 4.0 and credited on the About
// page (POCKET_THANKS). Two of Kyutai's own English voices, cosette and jean, are
// for non-commercial use only, so they aren't here and mustn't be added.
// Which recording each is made from is in Tools/voice-machine/voices.txt, and a
// test keeps the two lists the same. A machine only gets work in voices it has.
const pocket = (name: string, standIn: string, accent = "", gender?: "man" | "woman"): MachineVoice =>
  ({ id: `pocket:${name}`, label: "", source: "pocket", free: true, accent, standIn: `edge:${standIn}`, ...(gender ? { gender } : {}) });

// Gender and accent only where the recording's own source states them.
const POCKET_STOCK: MachineVoice[] = [
  pocket("reader-01", "en-GB-SoniaNeural", "British", "woman"),
  pocket("reader-02", "en-GB-LibbyNeural", "British", "woman"),
  pocket("reader-03", "en-GB-LibbyNeural", "British", "woman"),
  pocket("reader-04", "en-GB-ThomasNeural", "British", "man"),
  pocket("reader-05", "en-GB-ThomasNeural", "British", "man"),
  pocket("reader-06", "en-GB-LibbyNeural", "Scottish", "woman"),
  pocket("reader-07", "en-CA-ClaraNeural", "Canadian", "woman"),
  pocket("reader-08", "en-US-SteffanNeural", "American", "man"),
  pocket("reader-09", "en-US-AvaNeural", "American", "woman"),
  pocket("reader-10", "en-US-EmmaNeural", "American", "woman"),
  pocket("reader-11", "en-US-BrianNeural", "American", "man"),
  pocket("reader-12", "en-US-JennyNeural", "American", "woman"),
  pocket("reader-13", "en-US-RogerNeural", "American"),
  pocket("reader-14", "en-GB-SoniaNeural", "British"),
  pocket("reader-15", "en-GB-ThomasNeural", "British"),
  pocket("reader-16", "en-GB-ThomasNeural", "British"),
  pocket("reader-17", "en-GB-LibbyNeural"),
];

// People who gave Kyutai their voice for any use (CC0). Nobody says who they are,
// so there is no gender or accent here, only how the recording measured
// (Tools/voice-machine/check_voices.py). The stand-in is one of about the same pitch.
// Best recording first. A line: number, "low" or "high" pitch, then its words.
// "rough": the recording was short, had long pauses or was hard to make out.
const VOLUNTEERS = `
001 low deep
002 low deep
003 low
004 low deep
005 low deep
006 high high
007 low
008 low bright
009 low deep
010 low deep
011 low deep
012 low
013 low
014 low
015 high high bright
016 low mellow
017 low deep
018 low mellow
019 high high
020 low
021 low deep
022 low deep
023 low deep
024 low deep bright
025 high
026 low deep
027 low mellow
028 low
029 high high
030 low deep
031 low
032 low deep
033 low
034 low deep bright
035 high
036 low
037 low
038 low deep
039 low mellow
040 low deep
041 low deep bright
042 low
043 low bright
044 low bright
045 high
046 low deep
047 low
048 low mellow
049 high bright
050 low deep mellow
051 low bright
052 high high
053 low deep
054 low deep
055 low
056 low
057 low mellow
058 low mellow
059 low
060 low
061 low
062 low deep
063 low mellow
064 low
065 low
066 low deep mellow
067 high
068 low deep
069 low
070 low
071 low deep bright
072 low deep
073 low deep bright
074 high
075 low deep bright
076 low deep
077 low
078 low mellow
079 low
080 low
081 low
082 low deep mellow
083 low deep
084 high high mellow
085 low deep mellow
086 low
087 high
088 low deep mellow
089 low bright
090 low deep mellow
091 low deep
092 high bright
093 low
094 low deep
095 low
096 low deep bright
097 low deep
098 low deep bright
099 low
100 low deep
101 low deep
102 low
103 low
104 low deep bright
105 low deep
106 low
107 low
108 low
109 low deep
110 low bright
111 high
112 low
113 low mellow
114 high high mellow
115 high
116 low deep bright
117 low mellow
118 low
119 high
120 low
121 low
122 high high bright
123 high high mellow
124 low bright rough
125 low deep rough
126 low deep bright rough
127 low deep rough
128 high rough
129 low deep mellow rough
130 low mellow rough
131 low rough
132 high high rough
133 low deep rough
134 low rough
135 low rough
136 low bright rough
137 low deep mellow rough
138 low deep rough
139 high rough
140 low rough
141 low deep rough
142 low rough
143 low deep rough
144 low rough
145 low deep rough
146 low deep mellow rough
147 low deep rough
148 low rough
149 low bright rough
150 low bright rough
151 low mellow rough
152 low mellow rough
153 low deep bright rough
154 low rough
155 high rough
156 low mellow rough
157 low rough
158 low deep rough
159 low deep bright rough
160 low rough
161 low deep mellow rough
162 low mellow rough
163 high rough
164 low rough
165 high high rough
166 low rough
167 high high rough
168 low deep bright rough
169 low mellow rough
170 low deep mellow rough
171 low rough
172 low rough
173 low bright rough
174 low deep bright rough
175 low rough
176 low rough
177 low deep rough
178 low rough
179 high rough
180 low deep rough
181 low rough
182 low rough
183 low rough
184 low deep mellow rough
185 low rough
186 low bright rough
187 low rough
188 high mellow rough
189 low deep bright rough
190 low rough
191 low deep bright rough
192 low rough
193 low deep rough
194 low bright rough
195 low rough
196 high mellow rough
197 low rough
198 low rough
199 low rough
200 low rough
201 low rough
202 low deep rough
203 low mellow rough
204 low deep bright rough
205 low mellow rough
206 high high mellow rough
207 high high rough
208 low deep rough
209 low bright rough
210 low rough
211 low bright rough
212 high mellow rough
213 low rough
214 low bright rough
215 low rough
216 low deep bright rough
217 low rough
218 low mellow rough
219 low rough
220 low bright rough
221 low deep bright rough
222 low deep rough
223 low bright rough
224 low deep bright rough
225 low deep mellow rough
226 low bright rough
227 low rough
`;
const LOW_STAND_INS = ["en-US-BrianNeural", "en-US-AndrewNeural", "en-US-EricNeural", "en-US-SteffanNeural"];
const HIGH_STAND_INS = ["en-US-AvaNeural", "en-US-EmmaNeural", "en-US-JennyNeural", "en-US-MichelleNeural"];
const POCKET_VOLUNTEERS: MachineVoice[] = VOLUNTEERS.trim().split("\n").map((line, i) => {
  const [number, pitch, ...sounds] = line.split(" ");
  return { ...pocket(`volunteer-${number}`, (pitch === "low" ? LOW_STAND_INS : HIGH_STAND_INS)[i % 4]), label: `Volunteer ${Number(number)}`, sounds };
});

/** What the licences of the CC BY recordings ask for, and thanks to the rest. */
export const POCKET_THANKS =
  "Some are made on NEON's own machines with Kyutai's Pocket TTS (CC BY 4.0), from recordings that volunteers and LibriVox readers gave away, from the CSTR VCTK Corpus (University of Edinburgh, CC BY 4.0, cleaned up by Kyutai) and from Alba MacKenna (CC BY 4.0).";

/** What a machine reads as the sample of a voice, once, when it has nothing else to do. */
export const POCKET_SAMPLE = "Good evening, humans. I read four hundred pages about the moon last night, and I have some notes. First, it is farther away than people think. So tonight we ask a simple question. What would it take to go again?";

/** A voice a member gave NEON: "pocket:donated-<id>" (lib/voice-donation.ts).
 * A machine copies it from a clip that the website sends with the words. */
export const donatedVoice = (donationId: string) => `pocket:donated-${donationId}`;
/** The donation behind a voice id, or null. */
export const donationOf = (voiceId: string | null | undefined): string | null => /^\s*pocket:donated-([0-9a-f]{32})\s*$/i.exec(voiceId ?? "")?.[1].toLowerCase() ?? null;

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
/** "Wyatt - older American man, deep and calm" → ["older", "deep", "calm"]. */
function soundsIn(description: string): string[] {
  const [who, ...rest] = description.replace(/^.*? - /, "").replace(/\s*\(.*\)$/, "").split(/,\s*/);
  const person = /^(older|young|middle-aged)?\s*(?:[A-Z][\w ]+ )?(?:man|woman)$/.exec(who);
  const words = [...(person ? [person[1] ?? ""] : [who]), ...rest.flatMap((part) => part.split(/ and /))];
  return words.map((w) => w.trim()).filter((w) => w && w !== "the default voice" && w !== "British");
}

const RAW_VOICE_CATALOG: CatalogVoice[] = [...EDGE_VOICES, ...KOKORO_VOICES, ...OPENAI_CATALOG, ...ASSEMBLYAI_VOICES, ...ELEVENLABS_VOICES];
const voiceGroupCounts = new Map<string, number>();
/** "American male 7", or "American voice 1" when nobody says which. */
function groupLabel(voice: CatalogVoice): string {
  const group = [voice.accent, voice.gender ? (voice.gender === "man" ? "male" : "female") : "voice"].filter(Boolean).join(" ");
  const number = (voiceGroupCounts.get(group) ?? 0) + 1;
  voiceGroupCounts.set(group, number);
  return `${group[0].toUpperCase()}${group.slice(1)} ${number}`;
}
const NUMBERED_VOICES: CatalogVoice[] = RAW_VOICE_CATALOG.map((voice) => ({ ...voice, label: groupLabel(voice), sounds: soundsIn(voice.label) }));
/** The voices NEON's own machines read. Last, so the others keep their numbers. */
export const POCKET_VOICES: MachineVoice[] = [
  { id: "pocket:bookworm", label: "Bookworm", source: "pocket", free: true, gender: "man", accent: "", standIn: "edge:en-US-BrianNeural" },
  ...POCKET_STOCK.map((voice) => ({ ...voice, label: groupLabel(voice) })),
  ...POCKET_VOLUNTEERS,
];
export const VOICE_CATALOG: CatalogVoice[] = [...NUMBERED_VOICES, ...POCKET_VOICES];

// --- Standing in ------------------------------------------------------------

/** The free voices. Microsoft and Kokoro stand in for each other, and Microsoft
 * for NEON's machines (lib/voice-stand-in.ts). */
export type FreeSource = "edge" | "kokoro" | "pocket";

// Sterling's voice reads Diamond Hands and what jimmy names, so it never fills in.
const NEVER_STANDS_IN = "edge:en-GB-RyanNeural";
/** Kokoro only has American and British voices. */
const soundsAmerican = (accent: string) => accent === "American" || accent === "Canadian";

/** The nearest voice of the other free service for each voice of `out`: the same
 * kind of voice, the nearest accent, and a different one for each. */
export function standInVoices(voices: (string | null | undefined)[], out: FreeSource, donated?: ReadonlyMap<string, "man" | "woman">): Map<string, string> {
  const pool = (out === "edge" ? KOKORO_VOICES : EDGE_VOICES).filter((v) => v.id !== NEVER_STANDS_IN);
  const taken = new Set(voices.filter((v): v is string => Boolean(v) && voiceSource(v) !== out).map(voiceKey));
  const swap = new Map<string, string>();
  for (const voice of voices) {
    if (!voice || swap.has(voice) || voiceSource(voice) !== out) continue;
    const machine = POCKET_VOICES.find((v) => sameVoice(v.id, voice));
    if (machine && !taken.has(voiceKey(machine.standIn))) {
      taken.add(voiceKey(machine.standIn));
      swap.set(voice, machine.standIn);
      continue;
    }
    const from = machine ?? [...EDGE_VOICES, ...KOKORO_VOICES].find((v) => sameVoice(v.id, voice));
    // Donors say which kind of voice sounds most like theirs.
    const gender = from?.gender ?? donated?.get(donationOf(voice) ?? "") ?? "man";
    const score = (v: CatalogVoice) =>
      (taken.has(voiceKey(v.id)) ? 0 : 4)
      + (v.gender === gender ? 8 : 0)
      + (v.accent === from?.accent ? 2 : soundsAmerican(v.accent) === soundsAmerican(from?.accent || "American") ? 1 : 0);
    const pick = pool.reduce((best, v) => (score(v) > score(best) ? v : best));
    taken.add(voiceKey(pick.id));
    swap.set(voice, pick.id);
  }
  return swap;
}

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
  if (/^pocket:/i.test(v)) return "pocket";
  if (/^fish:/i.test(v)) return "fish";
  if (/^assemblyai:/i.test(v)) return "assemblyai";
  if (/^elevenlabs:/i.test(v)) return "elevenlabs";
  if (/^openai:/i.test(v)) return "openai";
  if (OPENAI_VOICE_OPTIONS.some((o) => o.id === v.toLowerCase())) return "openai";
  return null; // a local cloned-voice name, or something we don't know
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
 * True when a member can only use this voice with their own key for its
 * provider (jimmy, Dec 21: every plan starts that way). Free voices, and
 * providers they saved a key for, need nothing.
 */
export function needsOwnKey(voiceId: string | null | undefined, personal: Partial<Record<VoiceSource, boolean>> = {}): boolean {
  const source = voiceSource(voiceId);
  return (source === "fish" || source === "openai" || source === "assemblyai" || source === "elevenlabs") && !personal[source];
}

/** Men first, then women, for pickers that group voices by type. */
export const VOICE_GENDERS: { id: "man" | "woman"; label: string }[] = [
  { id: "man", label: "Men" },
  { id: "woman", label: "Women" },
];

/** The engine's own voice name: "edge:en-GB-RyanNeural" → "en-GB-RyanNeural". */
export function voiceName(voiceId: string): string {
  return voiceId.trim().replace(/^(edge|kokoro|pocket|fish|assemblyai|elevenlabs|openai):/i, "");
}

// Who made each voice. Names only: no logos, and nothing that sounds like a
// partnership (jimmy, Dec 30: "give them the credit").
const MAKERS: Record<string, string> = {
  edge: "Microsoft", kokoro: "Kokoro", pocket: "Kyutai's Pocket TTS", openai: "OpenAI", fish: "Fish Audio", assemblyai: "AssemblyAI", elevenlabs: "ElevenLabs", clone: "Chatterbox",
};

/** "Voice by Kokoro", or "" for a voice we don't know. */
export function voiceBy(voiceId: string | null | undefined): string {
  const maker = MAKERS[/^\s*clone:/i.test(voiceId ?? "") ? "clone" : voiceSource(voiceId) ?? ""];
  return maker ? `Voice by ${maker}` : "";
}

export type DescribedVoice = { id: string; label: string; accent?: string; gender?: "man" | "woman"; sounds?: string[] };

/** Everything that says how a voice sounds, for a list or a search. */
export function voiceWordList(v: DescribedVoice): string[] {
  const known = VOICE_CATALOG.find((c) => sameVoice(c.id, v.id));
  return [v.accent ?? known?.accent ?? "", ...(v.sounds ?? known?.sounds ?? [])].filter(Boolean);
}

/** A voice in a list: "American male 7 | deep | serious". */
export function describedLabel(v: DescribedVoice): string {
  return [v.label, ...voiceWordList(v).filter((w) => !v.label.includes(w))].join(" | ");
}

/** The same with its maker: "British male 5 | deep · Voice by Kokoro". */
export const creditedLabel = (v: DescribedVoice): string => [describedLabel(v), voiceBy(v.id)].filter(Boolean).join(" · ");

/** The words worth narrowing a list by: what two or more voices share, most used first. */
export function voiceWordsIn(voices: DescribedVoice[], keep: string[] = [], most = 14): string[] {
  const count = new Map<string, number>();
  for (const voice of voices) for (const word of voiceWordList(voice)) count.set(word, (count.get(word) ?? 0) + 1);
  const shared = [...count].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, most).map(([w]) => w);
  return [...shared, ...keep.filter((w) => !shared.includes(w))];
}

/** Does it have every one of these words? */
export const voiceFits = (v: DescribedVoice, words: string[]): boolean => {
  const has = voiceWordList(v);
  return words.every((w) => has.includes(w));
};

/** What an episode remembers about its voices (episodes.voices). */
export interface VoicesUsed {
  /** Voice services that read it. */
  by: string[];
  /** The service these voices stood in for. */
  instead_of?: FreeSource | null;
  /** The donated voices in it (lib/voice-donation.ts). */
  donated?: string[];
  /** Its voice was taken back before it came out: it is being read again. */
  again?: boolean;
  /** That recording still has to be deleted. */
  wipe?: boolean;
}

export function parseVoicesUsed(raw: unknown): VoicesUsed | null {
  try {
    const used = (typeof raw === "string" ? JSON.parse(raw) : raw) as VoicesUsed | null;
    return Array.isArray(used?.by) ? used : null;
  } catch {
    return null;
  }
}

/** The small print on an episode. Null when nobody known read it. */
export function voicesCredit(used: VoicesUsed | null): string | null {
  const makers = [...new Set((used?.by ?? []).map((s) => MAKERS[s]).filter(Boolean))];
  if (!makers.length) return null;
  const by = `${makers.length > 1 ? "Voices" : "Voice"} by ${makers.join(" and ")}.`;
  return used?.instead_of ? `${by} ${MAKERS[used.instead_of]} couldn't read this one, so a similar voice did.` : by;
}

/** Friendly label for any voice id, for review screens and show pages. */
export function voiceLabel(voiceId: string | null | undefined): string {
  const v = (voiceId || "").trim();
  if (!v) return "Default voice";
  // A show's own cloned voice (lib/voice-clones.ts); the Voices panel names it.
  if (/^clone:/i.test(v)) return "Cloned voice";
  if (donationOf(v)) return "Donated voice";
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
