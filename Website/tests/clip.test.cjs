const { test } = require("node:test");
const assert = require("node:assert/strict");
const { bestParts, captionsFor, CLIP_LONGEST, fitWords, partSeconds, pausesIn, quoteOf, sentences, syllables, tapLine, wordsToPost } = require("../lib/clip.ts");

const STORY = [
  "Welcome to the show. Today we have two stories about people who did not plan ahead.",
  "The first one starts at a bakery on a quiet corner. A man named Mr. Alder walked in at 6:30 in the morning, and he asked for every loaf they had. The baker laughed. He was not joking.",
  "On March 3, 1998, someone stole a two-ton cheese from a parked truck. It was never found! Police followed a trail of crumbs for nearly a mile, then the trail simply stopped. Where do you hide two tons of cheese? Nobody has ever said.",
  "The driver had gone inside for coffee. He was away for eleven minutes, by his own account, and he left the keys on the seat. His boss called it the most expensive cup of coffee in the county.",
  "Years later a farmer found the empty crates behind a barn, stacked as neatly as library books. There was no cheese in them, of course, but there was a note. It said thank you.",
  "Thanks for listening. We will see you next time.",
];

/** A voice reading the words, with the uneven speed and pauses of a real one, and NEON's own open and close around it. */
function readAloud(paragraphs, seed = 7, pace = () => 0.19) {
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const values = [], said = [];
  const put = (seconds, loud) => { for (let i = 0; i < Math.round(seconds * 100); i++) values.push(loud ? loud * (0.4 + 0.6 * random()) : 0.0005); };
  for (let i = 0; i < 5; i++) { put(0.8, 0.3); put(0.2, 0); }
  put(0.7, 0);
  paragraphs.forEach((p, n) => {
    for (const s of sentences(p)) {
      const speed = pace(n) * (0.88 + 0.24 * random());
      for (const word of s.split(" ")) {
        const long = Math.max(0.1, syllables(word) * speed * (0.75 + 0.5 * random()));
        said.push({ word, at: values.length / 100 });
        put(long, 0.25);
        if (/[,;:]$/.test(word) && random() < 0.75) put(0.1 + 0.25 * random(), 0);
      }
      put(0.35 + 0.35 * random(), 0);
    }
    put(0.3, 0);
  });
  for (let i = 0; i < 4; i++) { put(0.9, 0.3); put(0.25, 0); }
  return { sound: { values: Float32Array.from(values), seconds: values.length / 100 }, said };
}
const missedBy = (timing, said) => timing.words.map((w, i) => Math.abs(w.start - said[i].at)).sort((a, b) => a - b);

test("sentences end where they end, not at Mr. or 6.30", () => {
  assert.deepEqual(sentences("Mr. Alder paid $3.50. “Really?” she said. He did!"), ["Mr. Alder paid $3.50.", "“Really?” she said.", "He did!"]);
  assert.deepEqual(sentences("No full stop here"), ["No full stop here"]);
});

test("the words land on the voice, all the way through", () => {
  for (const seed of [1, 2, 3, 4]) {
    const { sound, said } = readAloud(STORY, seed);
    const timing = fitWords(STORY.join("\n\n"), sound);
    assert.deepEqual(timing.words.map((w) => w.text), said.map((w) => w.word));
    const off = missedBy(timing, said);
    assert.ok(off[Math.floor(off.length / 2)] < 0.2, `half are within a fifth of a second (seed ${seed}: ${off[Math.floor(off.length / 2)]})`);
    assert.ok(off[Math.floor(off.length * 0.95)] < 0.9, `nearly all are within a second (seed ${seed}: ${off[Math.floor(off.length * 0.95)]})`);
  }
});

test("two hosts: names are not said, and each has their own speed", () => {
  const script = STORY.map((p, i) => `${i % 2 ? "Coach" : "Sonny"}: ${p}`).join("\n\n");
  const { sound, said } = readAloud(STORY, 5, (n) => (n % 2 ? 0.15 : 0.2));
  const timing = fitWords(script, sound);
  assert.doesNotMatch(timing.lines.map((l) => l.text).join(" "), /Sonny|Coach/);
  const off = missedBy(timing, said);
  assert.ok(off[Math.floor(off.length / 2)] < 0.25);
});

test("nothing breaks when the sound isn't the words, or there is nothing", () => {
  assert.deepEqual(fitWords("", { values: new Float32Array(500), seconds: 5 }), { lines: [], words: [] });
  assert.deepEqual(bestParts([]), []);
  const hum = { values: new Float32Array(3000).fill(0.2), seconds: 30 };
  assert.deepEqual(pausesIn(hum), []);
  const timing = fitWords(STORY.join("\n\n"), hum);
  assert.ok(timing.words.every((w) => w.start >= 0 && w.end <= 30.01 && w.end >= w.start));
});

test("the parts it finds are whole sentences, short, apart, and not the hello or the goodbye", () => {
  const { lines } = fitWords(STORY.join("\n\n"), readAloud(STORY, 3).sound);
  const parts = bestParts(lines);
  assert.ok(parts.length >= 2);
  for (const p of parts) {
    assert.ok(partSeconds(lines, p) >= 14 && partSeconds(lines, p) <= 45);
    assert.doesNotMatch(lines.slice(p.from, p.to + 1).map((l) => l.text).join(" "), /Welcome|Thanks for listening/);
  }
  const inOrder = [...parts].sort((a, b) => a.from - b.from);
  for (let i = 1; i < inOrder.length; i++) assert.ok(inOrder[i].from > inOrder[i - 1].to);
  assert.match(quoteOf(lines, parts[0]), /^On March 3, 1998/);
});

test("choosing your own: tap where it starts, tap where it ends, never too long", () => {
  const { lines } = fitWords(STORY.join("\n\n"), readAloud(STORY, 3).sound);
  const start = tapLine(lines, { from: 1, to: 9 }, 4, true);
  assert.deepEqual(start, { from: 4, to: 4 });
  assert.deepEqual(tapLine(lines, start, 6, false), { from: 4, to: 6 });
  assert.deepEqual(tapLine(lines, start, 2, false), { from: 2, to: 2 }, "a tap above it starts again there");
  const long = tapLine(lines, { from: 0, to: 0 }, lines.length - 1, false);
  assert.ok(partSeconds(lines, long) <= CLIP_LONGEST && long.to > 3);
});

test("captions are short, in order, and hold every word", () => {
  const timing = fitWords(STORY.join("\n\n"), readAloud(STORY, 3).sound);
  const [part] = bestParts(timing.lines);
  const from = timing.lines[part.from].start;
  const captions = captionsFor(timing.words, part, from);
  assert.equal(captions.flatMap((c) => c.words.map((w) => w.text)).join(" "), timing.lines.slice(part.from, part.to + 1).map((l) => l.text).join(" "));
  captions.forEach((c, i) => {
    assert.ok(c.words.map((w) => w.text).join(" ").length <= 26);
    assert.ok(c.to > c.from && (!captions[i + 1] || captions[i + 1].from >= c.to - 0.001));
  });
  assert.ok(Math.abs(captions[0].from) < 0.001);
});

test("the words to post say it's an AI-made show and link to that moment", () => {
  const text = wordsToPost("It was never found!", "The Great Cheese", "Odd Crimes", "https://example.com/episodes/1?t=83");
  assert.match(text, /^“It was never found!”/);
  assert.match(text, /The Great Cheese, from Odd Crimes\. An AI-made show on NEON\.\nhttps:\/\/example\.com\/episodes\/1\?t=83$/);
});
