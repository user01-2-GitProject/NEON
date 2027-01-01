// The station as tools for an agent (MCP over plain HTTP), so a Hermes DJ can
// plug in with an address and a key. Each call stands alone: no session is kept
// and nothing has to stay connected, so a DJ that drops off loses nothing and
// the station plays on.
//
// It is only another way through the same door (app/api/machine/station): it
// reads, and hands in through lib/station-hand-in.ts. Nothing here can approve.
import type { sql as SiteSql } from "@/lib/db";
import { stationAhead } from "@/lib/station";
import { forBots, handIn } from "@/lib/station-desk";
import { STATION_VOICES } from "@/lib/station-voice";

type Db = typeof SiteSql;
type Args = Record<string, unknown>;
type Tool = { name: string; description: string; inputSchema: Record<string, unknown>; run: (db: Db, bot: string, args: Args) => Promise<{ data: unknown; failed?: boolean }> };

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const words = (description: string) => ({ type: "string", description });
const object = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const BREAKS = {
  type: "array", minItems: 1, maxItems: 50, description: "The breaks, each 15 to 60 words as they would be said out loud.",
  items: object({ text: words("What the DJ says. Plain words, no stage directions."), song: words("Only when it is about one song: that song's title. It is then said just before it."), effect: words("A sound from station_notes that goes with it.") }, ["text"]),
};

async function give(db: Db, bot: string, one: Args) {
  const done = await handIn(db, JSON.stringify(one), bot);
  return done.ok
    ? { data: { added: done.added, already_had: done.same, words: done.words, worth_a_look: done.flags, next: "It waits for a person's thumbs up before anyone can hear it. The answer shows up in station_notes." } }
    : { data: { error: "Nothing was handed in.", problems: done.problems }, failed: true };
}

const TOOLS: Tool[] = [
  {
    name: "whats_on", description: "What NEON Live is playing this second, how long is left, and what comes after it.",
    inputSchema: object({}),
    run: async () => ({ data: await stationAhead() }),
  },
  {
    name: "station_notes", description: "The songs, sounds and shows that can be played, the station's DJs, the words used for good and bad breaks, and what a person said about earlier work. Give a DJ's name to get only that DJ's notes.",
    inputSchema: object({ dj: words("The DJ's name.") }),
    run: async (db, _bot, { dj }) => {
      const all = await forBots(db);
      const name = typeof dj === "string" ? dj.trim().toLowerCase() : "";
      return { data: { ...all, voices: STATION_VOICES, notes: name ? all.notes.filter((n) => n.dj?.toLowerCase() === name) : all.notes } };
    },
  },
  {
    name: "hand_in_breaks", description: "Hands in things for a DJ to say between songs. They wait for a person's thumbs up, then are read in the DJ's voice where the play order says the DJ talks.",
    inputSchema: object({ dj: words("The DJ who says them. The DJ has to exist."), lines: BREAKS }, ["dj", "lines"]),
    run: (db, bot, { dj, lines }) => give(db, bot, { kind: "lines", dj, lines }),
  },
  {
    name: "hand_in_play_order", description: "Hands in what the station plays, in order. It goes round from the start when it ends. Once a person gives it a thumbs up it replaces the order that is on.",
    inputSchema: object({
      name: words("A short name for this order."),
      play: {
        type: "array", minItems: 1, maxItems: 200, description: "Each step has exactly one of these.",
        items: object({ song: words("A song's title."), talk: words("A DJ's name: the DJ says their next approved break."), effect: words("A sound's name."), show: words("A NEON show's title.") }),
      },
    }, ["name", "play"]),
    run: (db, bot, { name, play }) => give(db, bot, { kind: "order", name, play }),
  },
  {
    name: "hand_in_dj", description: "Hands in a new DJ, or a new version of one. It waits for a person's thumbs up.",
    inputSchema: object({
      name: words("The DJ's name."), personality: words("Two or three sentences on who they are and how they talk."), music: words("The style, the instruments, the speed and the mood."),
      voice: words(`One of: ${Object.entries(STATION_VOICES).map(([name, how]) => `${name} (${how})`).join(", ")}.`),
      hours: { type: "array", items: { type: "string" }, description: 'Eastern time, like "06:00-09:00".' },
    }, ["name", "personality", "music", "voice"]),
    run: (db, bot, { name, personality, music, voice, hours }) => give(db, bot, { kind: "dj", name, personality, music, voice, hours }),
  },
];

type Reply = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

/** Answers one message. Null for a message that wants no answer. */
export async function answerMcp(db: Db, bot: string, raw: string): Promise<Reply | null> {
  const no = (id: Reply["id"], code: number, message: string): Reply => ({ jsonrpc: "2.0", id, error: { code, message } });
  let sent: unknown;
  try { sent = JSON.parse(raw); } catch { return no(null, -32700, "This isn't JSON."); }
  const { id, method, params } = (sent && typeof sent === "object" && !Array.isArray(sent) ? sent : {}) as { id?: unknown; method?: unknown; params?: Args };
  if (typeof method !== "string") return no(null, -32600, "Send one request at a time, with a method.");
  if (typeof id !== "string" && typeof id !== "number") return null;
  const yes = (result: unknown): Reply => ({ jsonrpc: "2.0", id, result });
  if (method === "initialize") {
    const asked = String(params?.protocolVersion ?? "");
    return yes({
      protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "neon-live-station", version: "1.0.0" },
      instructions: "NEON Live, a music station with AI DJs. whats_on is what's playing. station_notes is what can be played and what people thought of earlier work. Everything handed in waits for a person, and an approved order plays on by itself.",
    });
  }
  if (method === "ping") return yes({});
  if (method === "tools/list") return yes({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
  if (method !== "tools/call") return no(id, -32601, "This station doesn't do that.");
  const tool = TOOLS.find((t) => t.name === params?.name);
  if (!tool) return no(id, -32602, `The tools are: ${TOOLS.map((t) => t.name).join(", ")}.`);
  const args = params?.arguments;
  const { data, failed } = await tool.run(db, bot, args && typeof args === "object" && !Array.isArray(args) ? (args as Args) : {});
  return yes({ content: [{ type: "text", text: JSON.stringify(data) }], isError: Boolean(failed) });
}
