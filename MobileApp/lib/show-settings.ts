// Show settings: change a show after it's made (name, about, host voice and
// name, schedule, length). Edits the same spec the website uses
// (GET/PUT /api/shows/[id]/spec), keeping every field this screen doesn't
// touch exactly as it was. Pure TypeScript, so tests can run it directly.
import { ABOUT_MAX, cleanTitle, HOSTS, LENGTHS, TITLE_MAX } from "./creator";

/** The spec as the server sends it; fields we don't edit pass straight through. */
export type ShowSpec = {
  title: string;
  tagline: string;
  hosts: { name: string; voice: string }[];
  cadence: string;
  schedule_time: string;
  timezone: string;
  target_minutes: number;
  image_url: string;
  body: string;
  [key: string]: unknown;
};

export type HostSetting = { name: string; voice: string };

export type ShowSettings = {
  title: string;
  about: string;
  hosts: HostSetting[];
  cadence: string;
  time: string;
  minutes: number;
};

/** Every cadence the server knows, in plain words. The app only offers the first four for new picks. */
export const CADENCE_CHOICES: { id: string; label: string }[] = [
  { id: "manual", label: "Only when I tap Generate" },
  { id: "daily", label: "Every day" },
  { id: "weekdays", label: "Weekdays" },
  { id: "weekly", label: "Once a week" },
  { id: "twice_weekly", label: "Twice a week" },
  { id: "twice_daily", label: "Twice a day" },
  { id: "days", label: "On set days" },
];

const ABOUT_HEADING = /^##\s*About the show\s*$/im;

/** What the show is about: the brief's "About the show" section, else the tagline. */
export function aboutFromSpec(spec: Pick<ShowSpec, "body" | "tagline">): string {
  const body = spec.body ?? "";
  const m = ABOUT_HEADING.exec(body);
  if (m) {
    const rest = body.slice(m.index + m[0].length);
    const end = rest.search(/^##\s/m);
    const text = (end === -1 ? rest : rest.slice(0, end)).trim();
    if (text) return text;
  }
  return (spec.tagline ?? "").trim();
}

/** The brief with its "About the show" section set to `about` (added after Format if missing). */
export function withAbout(body: string, about: string): string {
  const text = about.trim();
  const section = `## About the show\n${text}`;
  const m = ABOUT_HEADING.exec(body);
  if (m) {
    const before = body.slice(0, m.index);
    const rest = body.slice(m.index + m[0].length);
    const end = rest.search(/^##\s/m);
    const after = end === -1 ? "" : `\n\n${rest.slice(end)}`;
    return `${before}${section}${after}`.trim();
  }
  if (!body.trim()) return section;
  const format = /^##\s*Format\s*$/im.exec(body);
  if (format) {
    const rest = body.slice(format.index + format[0].length);
    const end = rest.search(/^##\s/m);
    if (end !== -1) {
      const cut = format.index + format[0].length + end;
      return `${body.slice(0, cut).trimEnd()}\n\n${section}\n\n${body.slice(cut)}`.trim();
    }
    return `${body.trimEnd()}\n\n${section}`;
  }
  return `${section}\n\n${body.trim()}`;
}

export function settingsFromSpec(spec: ShowSpec): ShowSettings {
  return {
    title: spec.title ?? "",
    about: aboutFromSpec(spec),
    hosts: (spec.hosts ?? []).map((h) => ({ name: h.name ?? "", voice: h.voice ?? "" })),
    cadence: spec.cadence || "manual",
    time: spec.schedule_time || "08:00",
    minutes: Number(spec.target_minutes) || 5,
  };
}

function firstSentence(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const sentence = /^(.+?[.!?])(\s|$)/.exec(flat)?.[1] ?? flat;
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
}

/** The problem with these settings, or null when they can be saved. */
export function settingsError(s: ShowSettings): string | null {
  const title = cleanTitle(s.title);
  if (!title) return "Give the show a name.";
  if (title.length > TITLE_MAX) return `Keep the name under ${TITLE_MAX} characters.`;
  if (s.about.trim().length < 10) return "Say a little more about what it's about.";
  if (s.about.length > ABOUT_MAX) return `Keep it under ${ABOUT_MAX} characters.`;
  if (!s.hosts.length) return "The show needs a host.";
  if (s.hosts.some((h) => !h.name.trim())) return "Every host needs a name.";
  if (s.hosts.some((h) => h.name.length > 40)) return "Keep host names short.";
  if (s.cadence !== "manual" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time)) return "Use a time like 08:00.";
  return null;
}

/**
 * The spec to PUT back: the edited fields changed, everything else as it was.
 * Uploaded covers are relative links the spec can't carry, so those go back
 * blank and the server keeps the cover.
 */
export function applySettings(spec: ShowSpec, s: ShowSettings): ShowSpec {
  const about = s.about.trim();
  return {
    ...spec,
    title: cleanTitle(s.title),
    tagline: firstSentence(about),
    body: withAbout(spec.body ?? "", about),
    hosts: s.hosts.map((h) => ({ name: h.name.trim(), voice: h.voice })),
    cadence: s.cadence,
    schedule_time: s.cadence === "manual" ? spec.schedule_time || "08:00" : s.time,
    target_minutes: s.minutes,
    image_url: /^https:\/\//i.test(spec.image_url ?? "") ? spec.image_url : "",
  };
}

/** The voice's friendly name: a free host's name, the show's cloned voice, else "Custom voice". */
export function voiceLabel(voice: string, clones: { voice: string; name: string }[] = []): string {
  const clone = clones.find((c) => c.voice === voice);
  if (clone) return `${clone.name} (cloned voice)`;
  if (/^clone:/i.test(voice)) return "Cloned voice";
  return HOSTS.find((h) => h.voice === voice)?.name ?? "Custom voice";
}

/** Lengths to offer: the usual ones, plus the show's current length if it's different. */
export function lengthChoices(current: number): number[] {
  const list: number[] = [...LENGTHS];
  if (!list.includes(current)) list.push(current);
  return list.sort((a, b) => a - b);
}
