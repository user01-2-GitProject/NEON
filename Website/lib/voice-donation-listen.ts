// Turns a line someone just read into words, to see that they read this line.
// Cloudflare's own copy of Whisper: it keeps nothing, and today's limit stays
// inside what the account gets for free. Where it isn't there or is used up,
// the line counts as unchecked and the person who listens is told so.
import { sql } from "@/lib/db";

const MODEL = "@cf/openai/whisper-large-v3-turbo";
/** About 100 minutes of sound at most; 10,000 free units are about 214. */
const PER_DAY = 400;

type Ai = { run(model: string, input: { audio: string; language: string }): Promise<{ text?: unknown }> };

async function ai(): Promise<Ai | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return (env as unknown as { AI?: Ai }).AI ?? null;
  } catch {
    return null;
  }
}

export async function wordsIn(wav: Uint8Array): Promise<string | null> {
  const ears = await ai();
  if (!ears) return null;
  try {
    const key = `donation_checks:${new Date().toISOString().slice(0, 10)}`;
    const [row] = (await sql`
      insert into app_settings (key, value, updated_at) values (${key}, '1', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      on conflict (key) do update set value = cast(value as integer) + 1, updated_at = excluded.updated_at
      where cast(value as integer) < ${PER_DAY} returning value
    `) as { value: string }[];
    if (!row) return null;
    const { text } = await ears.run(MODEL, { audio: Buffer.from(wav).toString("base64"), language: "en" });
    return typeof text === "string" ? text : null;
  } catch (err) {
    // Never the words themselves.
    console.warn(`[voices] a donated line couldn't be checked: ${err instanceof Error ? err.name : "error"}`);
    return null;
  }
}
