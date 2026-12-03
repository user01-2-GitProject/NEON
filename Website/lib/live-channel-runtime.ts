// Server wiring for the NEON Live channel: model access and voicing.
import { sql } from "@/lib/db";
import { resolveLlmConfig } from "@/lib/settings";
import { speakTurn } from "@/lib/live-voice";
import { ensureChannel, openRouterChat, topUp, wake, type ChannelIds, type ChatFn } from "@/lib/live-channel";

export async function channelChat(): Promise<ChatFn | null> {
  const config = await resolveLlmConfig();
  if (config.openRouterApiKey) return openRouterChat(config.openRouterApiKey);
  // Local testing without a model key: canned hosts. Never in production.
  if (process.env.LIVE_CHANNEL_DEMO_HOSTS === "1" && process.env.NODE_ENV !== "production") return demoChat;
  return null;
}

let demoRound = 0;
const demoChat: ChatFn = async (_model, system, user) => {
  if (system.includes("review lines")) return '{"drop":[]}';
  demoRound += 1;
  const headline = user.match(/^- (.+)$/m)?.[1] ?? "today's stories";
  const guest = user.match(/Guests in the room just said:\n([^:\n]+):/)?.[1];
  return [
    guest ? `REX: Good to hear from you, ${guest}. Thanks for jumping in.` : `REX: Round ${demoRound} here on NEON Live.`,
    `NOVA: Let's talk about ${headline}.`,
    "REX: What stood out to you?",
    "NOVA: Mostly how fast the story moved this week.",
  ].join("\n");
};

/** Make audio for queued lines in air order (earliest first). */
export async function voiceTurns(ids: string[]): Promise<void> {
  for (const id of ids) await speakTurn(id);
}

/** Heartbeat follow-up: wake the channel if it was idle, then keep the queue full. */
export async function runChannel(opts: { wake: boolean; force?: boolean; ids?: ChannelIds }): Promise<void> {
  try {
    const ids = opts.ids ?? (await ensureChannel(sql));
    if (opts.wake) {
      // Chat keeps 3 days; tidy up each time the channel starts.
      const { pruneChat } = await import("@/lib/live-chat");
      await pruneChat(sql).catch((err) => console.error(`[live-chat] prune: ${err instanceof Error ? err.message : String(err)}`));
      const { getState } = await import("@/lib/live-channel");
      const state = await getState(sql);
      if (state.enabled) {
        const leadIn = await wake(sql, ids, state);
        // Voice the station ID first so the first viewer hears something fast,
        // write the host's opener while the rest of the lead-in is voiced.
        await voiceTurns(leadIn.slice(0, 1));
        const [, hostIds] = await Promise.all([voiceTurns(leadIn.slice(1)), topUp(sql, ids, await channelChat(), { force: true })]);
        await voiceTurns(hostIds);
        return;
      }
    }
    await voiceTurns(await topUp(sql, ids, await channelChat(), { force: opts.force }));
  } catch (err) {
    console.error(`[live-channel] ${err instanceof Error ? err.message : String(err)}`);
  }
}
