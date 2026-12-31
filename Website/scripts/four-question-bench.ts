// Tries the four questions on very specific made-up ideas with the website's
// own writer, and writes down what came back: the four answers, the show, and
// the script. Saves nothing on the website and publishes nothing.
//
// From Website/, with OPENROUTER_API_KEY set (never printed):
//   LLM_PROVIDER=openrouter node --import tsx scripts/four-question-bench.ts out.md
// OPENROUTER_MODEL picks another writer. Stops at 50 cents.
// IDEA=file.json tries the one idea in that file instead (scripts/ideas has one).
// AUDIO=folder also reads each script aloud, with free voices only, into that folder.
// EXAMPLES=folder tries it with the example scripts in there (docs/WRITER-EXAMPLES.md).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { completeText, generateScript, parseJsonObject } from "@/lib/claude";
import { CASTING_VOICES, DESIGN_TOKENS, designProblems, designShow, readAnswers, showFromDesign, whatWeChose } from "@/lib/four-questions";
import { checkScript, needsRewrite, rewriteNotes } from "@/lib/script-check";
import { showLanguage } from "@/lib/show-kind";
import { readLines } from "@/lib/show-lines";
import { buildStyleGuide } from "@/lib/show-spec";
import { synthesize } from "@/lib/tts";
import { voiceLabel } from "@/lib/voices";
import { exampleRules, pickExamples, readExample } from "@/lib/writer-examples";

const IDEAS: Record<string, string>[] = process.env.IDEA ? [JSON.parse(readFileSync(process.env.IDEA, "utf8"))] : [
  { about: "Bringing one 1974 wooden sailboat back to life in a driveway in Duluth", hosts: "Rosa, 71, a retired shipyard welder, and her nephew Theo, 26, who learned everything from videos", dynamic: "She lets him be wrong and then hands him the right tool. He never admits it.", anything: "Keep it clean" },
  { about: "The three vending machines at a bus depot in Tulsa and the people who use them after midnight", hosts: "Night janitor named Odell", dynamic: "He talks to you like you're the only other person awake", anything: "Made up stories, never spooky" },
  { about: "Competitive jigsaw puzzling, only the 1000 piece solo event", hosts: "Two sisters, Pilar and Inés, who came second and third at the same nationals", dynamic: "Polite until somebody brings up the edge pieces", anything: "" },
  { about: "Why old elevators in Buffalo grain silos were built the way they were", hosts: "A structural engineer and her dad, who used to clean them", dynamic: "She explains it, he tells her what it smelled like", anything: "true stuff only" },
  { about: "sourdough", hosts: "two guys", dynamic: "", anything: "" },
];

const CAP_USD = 0.5;
let spent = 0;
let unpriced = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (spent > CAP_USD) throw new Error(`Stopped: spent $${spent.toFixed(3)}`);
  const res = await realFetch(input, init);
  const data = (await res.clone().json().catch(() => null)) as { usage?: { cost?: number } } | null;
  if (typeof data?.usage?.cost === "number") spent += data.usage.cost;
  else if (data?.usage) unpriced++;
  return res;
};

const folder = process.env.EXAMPLES;
const examples = (folder ? readdirSync(folder) : []).map((name) => {
  const { example, problems } = readExample(readFileSync(join(folder!, name), "utf8"));
  if (problems.length) throw new Error(`${name}: ${problems.join(" ")}`);
  return example;
});

/** Free voices only, whatever the show says. A failed reading keeps the script. */
async function readAloud(into: string, title: string, script: string, hosts: { name: string; voice: string }[]): Promise<string> {
  try {
    const other = hosts.find((h) => !CASTING_VOICES.some((v) => v.id === h.voice));
    if (other) throw new Error(`${other.name}'s voice isn't one of the free ones.`);
    const { audio } = await synthesize(script, hosts[0].voice, hosts);
    mkdirSync(into, { recursive: true });
    const file = join(into, `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "episode"}.mp3`);
    writeFileSync(file, audio);
    return `Audio: ${file}`;
  } catch (err) {
    return `Audio failed: ${err instanceof Error ? err.message : String(err)}`;
  }
}

async function main() {
  const out: string[] = [];
  for (const idea of IDEAS) {
    const answers = readAnswers(idea);
    const heading = `# ${answers.about}`;
    try {
      const design = await designShow(answers, async ({ system, user }) =>
        parseJsonObject((await completeText({ system, user, maxTokens: DESIGN_TOKENS, noThinking: true })).text));
      const spec = showFromDesign(design, answers);
      const styleGuide = buildStyleGuide(spec);
      const args = {
        showTitle: spec.title,
        showDescription: spec.tagline,
        targetMinutes: spec.target_minutes,
        briefings: [],
        styleGuide,
        examples: exampleRules(pickExamples(examples, styleGuide, spec.hosts.length)),
        hosts: spec.hosts,
        language: showLanguage(styleGuide),
        today: new Date().toISOString().slice(0, 10),
        timezone: spec.timezone,
      };
      // The same check, and one rewrite, that an episode gets on the website.
      let { result, model } = await generateScript(args);
      let issues = checkScript(result.script, spec.target_minutes);
      if (needsRewrite(issues)) {
        const second = await generateScript({ ...args, previous: result, fixNotes: rewriteNotes(issues) });
        const left = checkScript(second.result.script, spec.target_minutes);
        if (left.length <= issues.length) {
          result = second.result;
          model = second.model;
          issues = left;
        }
      }
      out.push(
        heading,
        `Hosts: ${answers.hosts || "(blank)"}\nDynamic: ${answers.dynamic || "(blank)"}\nAnything else: ${answers.anything || "(blank)"}`,
        `## The show: ${spec.title}\n${spec.tagline}\nVoices: ${spec.hosts.map((h) => `${h.name}, ${voiceLabel(h.voice)}`).join("; ")}\nGenre: ${spec.genres[0] ?? "none"}`,
        whatWeChose(design, answers, spec).map((c) => `- ${c.text}`).join("\n"),
        `Still wrong after two tries: ${designProblems(design, answers).join(" ") || "nothing"}`,
        `## The edit page\n${readLines(spec).map((g) => `${g.label}\n${g.lines.map((l) => `- ${l.label}: ${l.choices?.find((c) => c.value === l.value)?.label ?? l.value}`).join("\n")}`).join("\n\n")}`,
        `## The setup the writer reads\n${styleGuide}`,
        `Problems the script check still sees: ${issues.map((i) => i.message).join(" ") || "none"}`,
        `## The script (${model})\nEpisode: ${result.title}\n\n${result.script}`,
      );
      if (process.env.AUDIO) out.push(await readAloud(process.env.AUDIO, spec.title, result.script, spec.hosts));
    } catch (err) {
      out.push(heading, `FAILED: ${err instanceof Error ? err.message : String(err)}`);
    }
    console.log(`${answers.about.slice(0, 50)}: $${spent.toFixed(4)} so far`);
  }
  const cost = `$${spent.toFixed(4)}${unpriced ? `, plus ${unpriced} answers that came without a price` : ""}`;
  const file = process.argv[2] ?? "four-question-bench.md";
  writeFileSync(file, `${out.join("\n\n")}\n\nSpent: ${cost}\n`);
  console.log(`Written to ${file}. Spent ${cost}.`);
}

void main();
