// Clips: the thinking behind "Make a video clip" (components/ClipMaker.tsx).
// Which words are said when, which parts are worth posting, and what the
// captions show. Plain sums with no browser and no server code, so the tests
// can run them. The sound is lib/clip-sound.ts, the picture lib/clip-video.ts.
//
// NEON has the exact words of every episode but not when each one is said. The
// sound has pauses, and a voice pauses at the end of a sentence, so the words
// are fitted to the pauses (fitWords). A slip in one place can't push the rest
// of the episode off.

/** A piece of a sentence said in one breath. */
type Breath = { words: string[]; weight: number; sentenceEnds: boolean; line: number; who: string };
/** One sentence of the episode. */
export type ClipLine = { text: string; start: number; end: number; opens: boolean; closes: boolean };
export type ClipWord = { text: string; start: number; end: number; line: number };
/** Loudness, 100 readings a second. */
export type Loudness = { values: Float32Array; seconds: number };
export type Timing = { lines: ClipLine[]; words: ClipWord[] };
/** First and last line, both included. */
export type ClipPart = { from: number; to: number };

export const PER_SECOND = 100;
export const CLIP_LONGEST = 60;
const SHORT_FORM = /(?:\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|Gen|Lt|Sgt|Capt|Rev|Prof|No|Inc|Co|a\.m|p\.m)|\b[A-Z])\.$/;

/** Roughly how long a word takes to say, in syllables. */
export function syllables(word: string): number {
  const bare = word.replace(/[^\p{L}\p{N}$%]/gu, "");
  const digits = bare.replace(/\D/g, "").length;
  if (digits) return Math.max(1, Math.round(digits * 1.45)) + (/[$%]/.test(bare) ? 2 : 0);
  if (/^[A-Z]{2,5}$/.test(bare)) return bare.length;
  return Math.max(1, (bare.toLowerCase().replace(/(?:[^l]e|es|ed)$/, (end) => (/^[td]?ed$/.test(end) ? end : end[0])).match(/[aeiouyà-ü]+/g) ?? []).length);
}

/** The words as they are said: no speaker names, no stage directions, no marks. */
function spoken(script: string): { text: string; who: string; opens: boolean }[] {
  const paragraphs = script.replace(/\r\n/g, "\n").split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const label = /^\**([\p{Lu}][\p{L}\p{N}.' -]{0,30}?)\**:\**\s+/u;
  const seen = new Map<string, number>();
  for (const p of paragraphs) { const name = label.exec(p)?.[1]; if (name) seen.set(name, (seen.get(name) ?? 0) + 1); }
  let who = "";
  return paragraphs.map((p) => {
    // "Here's the thing: …" starts one paragraph. A host starts many.
    const name = label.exec(p)?.[1];
    if (name && (seen.get(name) ?? 0) > 1) { who = name; p = p.replace(label, ""); }
    return { text: p.replace(/\[[^\]]*\]/g, " ").replace(/^#+\s*/, "").replace(/[*_`]+/g, "").replace(/\s+/g, " ").trim(), who, opens: true };
  }).filter((p) => /[\p{L}\p{N}]/u.test(p.text));
}

export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const piece of text.match(/[^.!?…]+(?:[.!?…]+["”’')\]]*(?=\s|$)|[.!?…]+|$)/g) ?? [text]) {
    const last = out[out.length - 1];
    // "Mr. Ripple", "3.5" and "“Really?” she said" are not the end of anything.
    if (last !== undefined && (/^\s*\p{Ll}/u.test(piece) || SHORT_FORM.test(last.trim()) || !/[.!?…]["”’')\]]*$/.test(last) || !/^\s/.test(piece))) out[out.length - 1] = last + piece;
    else out.push(piece);
  }
  return out.map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/** Where the episode goes quiet, in seconds. */
export function pausesIn({ values }: Loudness): { from: number; to: number }[] {
  const sorted = Float32Array.from(values).sort();
  const loud = sorted[Math.floor(sorted.length * 0.9)] || 0;
  const floor = sorted[Math.floor(sorted.length * 0.02)] || 0;
  const limit = Math.max(loud * 0.045, Math.min(floor * 3, loud * 0.15));
  const out: { from: number; to: number }[] = [];
  let began = -1;
  for (let i = 0; i <= values.length; i++) {
    if (i < values.length && values[i] < limit) { if (began < 0) began = i; }
    else if (began >= 0) { if (i - began >= 7) out.push({ from: began / PER_SECOND, to: i / PER_SECOND }); began = -1; }
  }
  return out;
}

/** Give every word a time, by fitting the breaths of the script to the pauses in the sound. */
export function fitWords(script: string, sound: Loudness): Timing {
  const lines: (Omit<ClipLine, "start" | "end">)[] = [];
  const breaths: Breath[] = [];
  for (const paragraph of spoken(script)) {
    const said = sentences(paragraph.text);
    said.forEach((text, i) => {
      const words = text.split(/\s+/);
      let run: string[] = [];
      words.forEach((word, w) => {
        run.push(word);
        const ends = w === words.length - 1;
        if (!ends && !(/[,;:)—–]["”’]?$|^[—–-]$/.test(word) && run.length > 1)) return;
        breaths.push({ words: run, weight: run.reduce((n, x) => n + syllables(x), 0), sentenceEnds: ends, line: lines.length, who: paragraph.who });
        run = [];
      });
      lines.push({ text, opens: i === 0, closes: i === said.length - 1 });
    });
  }
  if (!breaths.length || !sound.values.length) return { lines: [], words: [] };

  const pauses = [{ from: 0, to: 0 }, ...pausesIn(sound).filter((p) => p.from > 0 && p.to < sound.seconds), { from: sound.seconds, to: sound.seconds }];
  // Talking time up to each pause, leaving the pauses themselves out.
  const talk = [0];
  const quiet = [0];
  for (let j = 1; j < pauses.length; j++) {
    talk[j] = talk[j - 1] + (pauses[j].from - pauses[j - 1].to);
    quiet[j] = quiet[j - 1] + Math.max(0, pauses[j].to - pauses[j].from - 0.12);
  }
  const total = talk[talk.length - 1];
  const weightOf = (pace: Map<string, number>) => {
    const sum = [0];
    for (const b of breaths) sum.push(sum[sum.length - 1] + b.weight * (pace.get(b.who) ?? 1));
    return sum;
  };

  let pace = new Map<string, number>();
  let places: number[] = [];
  for (let round = 0; round < 3; round++) {
    const weight = weightOf(pace);
    places = fit(breaths, weight, pauses, talk, quiet, total / weight[weight.length - 1]);
    // Two hosts don't talk at the same speed: learn each one's from the first fit.
    const heard = new Map<string, [number, number]>();
    for (let i = 0, from = 0; i < breaths.length; i++) {
      if (places[i + 1] < 0) continue;
      const names = new Set(breaths.slice(from, i + 1).map((b) => b.who));
      if (names.size === 1) {
        const [t, w] = heard.get(breaths[i].who) ?? [0, 0];
        heard.set(breaths[i].who, [t + talk[places[i + 1]] - talk[places[from]], w + breaths.slice(from, i + 1).reduce((n, b) => n + b.weight, 0)]);
      }
      from = i + 1;
    }
    const all = [...heard.values()].reduce(([t, w], [a, b]) => [t + a, w + b], [0, 0]);
    if (heard.size < 2 || !all[1]) { if (round) break; continue; }
    pace = new Map([...heard].map(([who, [t, w]]) => [who, w ? t / w / (all[0] / all[1]) : 1]));
  }

  // Between two known pauses, share the time out by syllables.
  const words: ClipWord[] = [];
  for (let i = 0, from = 0; i < breaths.length; i++) {
    if (places[i + 1] < 0) continue;
    const group = breaths.slice(from, i + 1);
    const start = pauses[places[from]].to;
    const end = pauses[places[i + 1]].from;
    const sum = group.reduce((n, b) => n + b.weight, 0);
    let at = start;
    for (const b of group) for (const text of b.words) {
      const long = ((end - start) * syllables(text)) / sum;
      words.push({ text, start: at, end: at + long, line: b.line });
      at += long;
    }
    from = i + 1;
  }
  const timed = lines.map((line) => ({ ...line, start: Infinity, end: 0 }));
  for (const w of words) { const l = timed[w.line]; l.start = Math.min(l.start, w.start); l.end = Math.max(l.end, w.end); }
  return { lines: timed, words };
}

/** For each breath's end, the pause it lands on, or -1 for none. The cheapest way through. */
function fit(breaths: Breath[], weight: number[], pauses: { from: number; to: number }[], talk: number[], quiet: number[], rate0: number): number[] {
  const n = breaths.length, m = pauses.length;
  // The open and close that NEON adds are talk that isn't in the script.
  const EDGE = 40;
  const whole = talk[m - 1];
  const rate = rate0 * 0.98;
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m).fill(Infinity));
  const back = Array.from({ length: n + 1 }, () => new Int32Array(m).fill(-1));
  for (let j = 0; j < m && pauses[j].to <= EDGE; j++) cost[0][j] = talk[j] * 0.04;
  for (let i = 1; i <= n; i++) {
    const near = weight[i] * rate0;
    const reach = 25 + whole * 0.06;
    for (let j = 1; j < m; j++) {
      if (talk[j] < near - reach - EDGE) continue;
      if (talk[j] > near + reach + EDGE) break;
      const long = pauses[j].to - pauses[j].from;
      const here = breaths[i - 1].sentenceEnds ? (j === m - 1 ? 0 : Math.max(0, 0.45 - long) * 4) : 0.15 + Math.max(0, long - 0.45) * 3;
      let missed = 0;
      for (let back1 = 1; back1 <= 14 && back1 <= i; back1++) {
        if (back1 > 1) missed += breaths[i - back1].sentenceEnds ? 3.2 : 0.35;
        const expected = (weight[i] - weight[i - back1]) * rate;
        const spread = 0.14 * expected + 0.14;
        for (let k = j - 1; k >= 0; k--) {
          const took = talk[j] - talk[k];
          if (took > expected * 2 + 1.2) break;
          const before = cost[i - back1][k];
          if (before === Infinity) continue;
          const off = (took - expected) / spread;
          const now = before + here + missed + 0.5 * Math.min(off * off, 30) + (quiet[j - 1] - quiet[k]) * 7;
          if (now < cost[i][j]) { cost[i][j] = now; back[i][j] = back1 * m + k; }
        }
      }
    }
  }
  let best = m - 1;
  for (let j = m - 1; j > 0 && pauses[m - 1].from - pauses[j].from <= EDGE; j--) {
    if (cost[n][j] + (whole - talk[j]) * 0.04 < cost[n][best] + (whole - talk[best]) * 0.04) best = j;
  }
  const places = new Array<number>(n + 1).fill(-1);
  if (cost[n][best] === Infinity) {
    // Nothing fits (the sound isn't these words): spread them evenly.
    places[0] = 0; places[n] = m - 1;
    return places;
  }
  for (let i = n, j = best; ; ) {
    places[i] = j;
    if (i === 0) break;
    const step = back[i][j];
    i -= Math.floor(step / m);
    j = step % m;
  }
  return places;
}

export const partSeconds = (lines: ClipLine[], part: ClipPart) => lines[part.to].end - lines[part.from].start;

const HOOKS = /\b(?:stole|stolen|robbed|murder(?:ed)?|kill(?:ed|er)?|secret|never|nobody|no one|worst|best|strange(?:st)?|wrong|mistake|million|billion|suddenly|disappeared|vanished|caught|police|impossible|except|actually|turns out|why|died|dead|lost|won)\b/gi;
const LEANS_BACK = /^["“]?(?:he|she|they|it|this|that|these|those|his|her|their|its|and|but|so|or|then|also|still|both|which|there|the (?:same|other|next|second|practical|answer|plan|result|reason|amount|explanation|note|footage))\b/i;
/** "In 2017, he was sentenced": who? */
const SOMEONE_UNNAMED = /^(?:\S+\s+){1,5}(?:he|she|they|him|her)\b/i;
const HOUSEKEEPING = /\b(?:welcome|episode|podcast|subscribe|thanks for|thank you for|listening|join us|next time|see you|I['’]m your host|today we|today['’]s show|let['’]s (?:move|turn|start|begin)|move on|moving on|NEON)\b/i;

/** The parts most worth posting, best first: they start clean, hook early and end on a finished thought. */
export function bestParts(lines: ClipLine[], count = 3): ClipPart[] {
  if (!lines.length) return [];
  const last = lines[lines.length - 1].end;
  const found: { part: ClipPart; score: number }[] = [];
  for (let from = 0; from < lines.length; from++) {
    const hook = lines[from].text;
    // A stranger hears this line first. It has to say who, where or when, and something odd.
    const names = hook.slice(1).match(/(?<![.!?“"] )\b\p{Lu}\p{Ll}+/gu)?.length ?? 0;
    let start = (lines[from].opens ? 0.7 : 0) - (LEANS_BACK.test(hook) ? 1.8 : SOMEONE_UNNAMED.test(hook) ? 1.2 : 0) + (/^[^“"]*\?/.test(hook) ? 0.6 : 0) + (/\b\d{4}\b/.test(hook) ? 0.5 : 0) + Math.min(0.8, names * 0.2) + Math.min(1.4, (hook.match(HOOKS)?.length ?? 0) * 0.7);
    if (hook.split(" ").length < 6) start -= 0.6;
    if (lines[from].start < last * 0.06) start -= 1.5;
    if (lines[from].start > last * 0.92) start -= 2;
    let housekeeping = 0;
    for (let to = from; to < lines.length; to++) {
      if (HOUSEKEEPING.test(lines[to].text)) housekeeping += 1.5;
      const seconds = partSeconds(lines, { from, to });
      if (seconds > 45) break;
      if (seconds < 14) continue;
      const punch = lines[to].text.split(" ").length <= 10 ? 0.7 : 0;
      found.push({ part: { from, to }, score: start - housekeeping + (lines[to].closes ? 1.1 : 0) + punch - Math.abs(seconds - 27) / 14 });
    }
  }
  if (!found.length) {
    // A very short episode is its own clip.
    let to = 0;
    while (to < lines.length - 1 && partSeconds(lines, { from: 0, to: to + 1 }) <= CLIP_LONGEST) to++;
    return [{ from: 0, to }];
  }
  found.sort((a, b) => b.score - a.score);
  const picked: ClipPart[] = [];
  for (const apart of [Math.min(60, last / 8), 0]) {
    for (const { part } of found) {
      if (picked.length >= count) break;
      if (picked.every((p) => lines[part.from].start > lines[p.to].end + apart || lines[part.to].end < lines[p.from].start - apart)) picked.push(part);
    }
  }
  return picked;
}

/** A tap on a line: the first tap starts the part, the next one ends it. Never longer than a clip may be. */
export function tapLine(lines: ClipLine[], part: ClipPart | null, tapped: number, starting: boolean): ClipPart {
  if (!part || starting || tapped < part.from) return { from: tapped, to: tapped };
  let to = tapped;
  while (to > part.from && partSeconds(lines, { from: part.from, to }) > CLIP_LONGEST) to--;
  return { from: part.from, to };
}

export type Caption = { words: { text: string; at: number }[]; from: number; to: number };

/** A few words at a time, big enough to read on a phone. Times count from the start of the clip. */
export function captionsFor(words: ClipWord[], part: ClipPart, startsAt: number, letters = 26): Caption[] {
  const groups: ClipWord[][] = [];
  let run: ClipWord[] = [];
  const flush = () => { if (run.length) groups.push(run); run = []; };
  for (const w of words) {
    if (w.line < part.from || w.line > part.to) continue;
    if (run.length && (run[0].line !== w.line || run.map((x) => x.text).join(" ").length + 1 + w.text.length > letters)) flush();
    run.push(w);
    if (/[.!?…]["”’]?$/.test(w.text) || (/[,;:]["”’]?$/.test(w.text) && run.length > 3)) flush();
  }
  flush();
  return groups.map((g, i) => {
    const ends = g[g.length - 1].end;
    const next = groups[i + 1]?.[0].start ?? ends + 0.4;
    return { words: g.map((w) => ({ text: w.text, at: w.start - startsAt })), from: g[0].start - startsAt, to: Math.min(next, ends + 1.2) - startsAt };
  });
}

/** The first line or so of a part, for its card. */
export function quoteOf(lines: ClipLine[], part: ClipPart, max = 120): string {
  let text = lines[part.from].text;
  for (let i = part.from + 1; i <= part.to && text.length + lines[i].text.length < max * 0.8; i++) text += ` ${lines[i].text}`;
  // It's shown in quote marks of its own, so any inside become single ones.
  text = text.replace(/[“"](?=\S)/g, "‘").replace(/[”"]/g, "’");
  return text.length > max ? `${text.slice(0, max).replace(/[\s,;:—–-]+\S*$/, "")}…` : text;
}

/** What to say with the clip. It says the show is made with AI, which the big apps ask for. */
export function wordsToPost(quote: string, title: string, show: string, link: string): string {
  return `“${quote}”\n\n${title}, from ${show}. An AI-made show on NEON.\n${link}`;
}
