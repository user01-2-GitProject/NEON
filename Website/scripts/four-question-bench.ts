// Tries the four questions on very specific made-up ideas with the website's
// own writer, and writes down what came back: the four answers, the show, and
// the script. Saves nothing on the website and publishes nothing.
//
// From Website/, with OPENROUTER_API_KEY set (never printed):
//   LLM_PROVIDER=openrouter node --import tsx scripts/four-question-bench.ts out.md
// OPENROUTER_MODEL picks another writer. Stops at 50 cents.
// EXAMPLES=folder tries it with the example scripts in there (docs/WRITER-EXAMPLES.md).
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { completeText, generateScript, parseJsonObject } from "@/lib/claude";
import { DESIGN_TOKENS, designProblems, designShow, readAnswers, showFromDesign, whatWeChose } from "@/lib/four-questions";
import { readLines } from "@/lib/show-lines";
import { buildStyleGuide } from "@/lib/show-spec";
import { voiceLabel } from "@/lib/voices";
import { exampleRules, pickExamples, readExample } from "@/lib/writer-examples";

const IDEAS: Record<string, string>[] = [
  { about: "Bringing one 1974 wooden sailboat back to life in a driveway in Duluth", hosts: "Rosa, 71, a retired shipyard welder, and her nephew Theo, 26, who learned everything from videos", dynamic: "She lets him be wrong and then hands him the right tool. He never admits it.", anything: "Keep it clean" },
  { about: "The three vending machines at a bus depot in Tulsa and the people who use them after midnight", hosts: "Night janitor named Odell", dynamic: "He talks to you like you're the only other person awake", anything: "Made up stories, never spooky" },
  { about: "Competitive jigsaw puzzling, only the 1000 piece solo event", hosts: "Two sisters, Pilar and Inés, who came second and third at the same nationals", dynamic: "Polite until somebody brings up the edge pieces", anything: "" },
  { about: "Why old elevators in Buffalo grain silos were built the way they were", hosts: "A structural engineer and her dad, who used to clean them", dynamic: "She explains it, he tells her what it smelled like", anything: "true stuff only" },
  { about: "sourdough", hosts: "two guys", dynamic: "", anything: "" },
];

const CAP_USD = 0.5;
let spent = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (spent > CAP_USD) throw new Error(`Stopped: spent $${spent.toFixed(3)}`);
  const res = await realFetch(input, init);
  const data = (await res.clone().json().catch(() => null)) as { usage?: { cost?: number } } | null;
  if (typeof data?.usage?.cost === "number") spent += data.usage.cost;
  return res;
};

const folder = process.env.EXAMPLES;
const examples = (folder ? readdirSync(folder) : []).map((name) => {
  const { example, problems } = readExample(readFileSync(join(folder!, name), "utf8"));
  if (problems.length) throw new Error(`${name}: ${problems.join(" ")}`);
  return example;
});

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
      const { result, model } = await generateScript({
        showTitle: spec.title,
        showDescription: spec.tagline,
        targetMinutes: spec.target_minutes,
        briefings: [],
        styleGuide,
        examples: exampleRules(pickExamples(examples, styleGuide, spec.hosts.length)),
        hosts: spec.hosts,
        today: new Date().toISOString().slice(0, 10),
        timezone: spec.timezone,
      });
      out.push(
        heading,
        `Hosts: ${answers.hosts || "(blank)"}\nDynamic: ${answers.dynamic || "(blank)"}\nAnything else: ${answers.anything || "(blank)"}`,
        `## The show: ${spec.title}\n${spec.tagline}\nVoices: ${spec.hosts.map((h) => `${h.name}, ${voiceLabel(h.voice)}`).join("; ")}\nGenre: ${spec.genres[0] ?? "none"}`,
        whatWeChose(design, answers, spec).map((c) => `- ${c.text}`).join("\n"),
        `Still wrong after two tries: ${designProblems(design, answers).join(" ") || "nothing"}`,
        `## The edit page\n${readLines(spec).map((g) => `${g.label}\n${g.lines.map((l) => `- ${l.label}: ${l.choices?.find((c) => c.value === l.value)?.label ?? l.value}`).join("\n")}`).join("\n\n")}`,
        `## The setup the writer reads\n${styleGuide}`,
        `## The script (${model})\nEpisode: ${result.title}\n\n${result.script}`,
      );
    } catch (err) {
      out.push(heading, `FAILED: ${err instanceof Error ? err.message : String(err)}`);
    }
    console.log(`${answers.about.slice(0, 50)}: $${spent.toFixed(4)} so far`);
  }
  const file = process.argv[2] ?? "four-question-bench.md";
  writeFileSync(file, `${out.join("\n\n")}\n\nSpent: $${spent.toFixed(4)}\n`);
  console.log(`Written to ${file}. Spent $${spent.toFixed(4)}.`);
}

void main();
