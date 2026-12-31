// The four lines someone reads to donate their voice. They are put together
// fresh each time, so an old recording of someone else won't match them.

const pick = <T>(from: readonly T[]): T => from[crypto.getRandomValues(new Uint32Array(1))[0] % from.length];

const who = ["my neighbor", "the baker", "our mail carrier", "my old teacher", "the bus driver", "a tired nurse", "my cousin", "the gardener", "a young waiter", "the librarian"];
const food = ["pancakes", "tomato soup", "lemon cake", "warm bread", "peach pie", "noodles", "apple butter", "corn muffins", "pickles", "cheese toast"];
const place = ["kitchen", "garage", "garden", "library", "train station", "harbor", "back porch", "school gym", "barn", "corner store"];
const animal = ["goose", "donkey", "parrot", "turtle", "rabbit", "goat", "old hound", "pony", "rooster", "seagull"];
const thing = ["umbrella", "ladder", "guitar", "lantern", "wooden spoon", "blanket", "bicycle", "teapot", "suitcase", "radio"];
const weather = ["windy", "foggy", "rainy", "sunny", "snowy", "frosty", "stormy", "cloudy"];
const day = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const month = ["January", "March", "April", "June", "August", "October", "November", "December"];

const TEMPLATES: (() => string[])[] = [
  () => ["One", pick(weather), pick(day), "in", pick(month) + ",", pick(who), "left a", pick(thing), "in the", pick(place), "and never came back for it."],
  () => ["I promised", pick(who), "that I would bring", pick(food), "to the", pick(place) + ",", "but a", pick(animal), "got there before me."],
  () => ["Every", pick(day), "in", pick(month) + ",", "the whole street smells of", pick(food) + ",", "and nobody ever asks why."],
  () => ["Did you hear about the", pick(animal), "that slept in the", pick(place), "all", pick(month) + ",", "right next to a", pick(thing) + "?"],
  () => ["It was too", pick(weather), "to go out, so", pick(who), "sat in the", pick(place), "and told me about the", pick(animal) + "."],
  () => ["Please put the", pick(thing), "back in the", pick(place), "before", pick(day) + ",", "because", pick(who), "will need it."],
];

/** Four lines, each from a different pattern. */
export function freshLines(): string[] {
  const left = [...TEMPLATES];
  return Array.from({ length: 4 }, () => {
    const template = pick(left);
    left.splice(left.indexOf(template), 1);
    return template().join(" ");
  });
}

const words = (text: string) => text.toLowerCase().normalize("NFKD").replace(/['\u2019]/g, "").replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);

const FRESH = new Set(words([...who, ...food, ...place, ...animal, ...thing, ...weather, ...day, ...month].join(" ")).filter((w) => w.length > 2 && w !== "the"));

/** Did they read this line? Most of its words, in order: people drop a word, and
 * the computer that listens mishears one now and then. */
export function readTheLine(line: string, heard: string): boolean {
  const want = words(line);
  const got = words(heard);
  if (got.length > want.length * 1.6 + 2) return false;
  // Longest run of matching words in the same order.
  let row = new Array<number>(got.length + 1).fill(0);
  for (const w of want) {
    const next = [0];
    for (let j = 0; j < got.length; j++) next.push(close(w, got[j]) ? row[j] + 1 : Math.max(row[j + 1], next[j]));
    row = next;
  }
  // The words that change from one time to the next show that it was read now.
  const missed = want.filter((w) => FRESH.has(w) && !got.some((g) => close(w, g))).length;
  return missed <= 1 && row[got.length] >= want.length * 0.75;
}

/** The same word, or one letter off in a longer one. */
function close(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (s: string, from: number) => s.slice(from);
  return rest(a, i + 1) === rest(b, i + 1) || rest(a, i) === rest(b, i + 1) || rest(a, i + 1) === rest(b, i);
}
