// Server wiring for the NEON Live channel: model access and voicing.
import { sql } from "@/lib/db";
import { resolveLlmConfig } from "@/lib/settings";
import { speakTurn } from "@/lib/live-voice";
import { enqueueJob } from "@/lib/jobs";
import {
  claimVoicing,
  ensureBumpers,
  ensureChannel,
  getState,
  openRouterChat,
  topUp,
  unvoicedLines,
  wake,
  type ChannelIds,
  type ChatFn,
} from "@/lib/live-channel";

/** How long one channel job keeps voicing before it lets the next one take over. */
const VOICE_BUDGET_MS = 120_000;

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

type VoiceDeps = {
  unvoiced: (sessionId: string) => Promise<string[]>;
  claim: (turnId: string) => Promise<boolean>;
  speak: (turnId: string) => Promise<boolean>;
  now: () => number;
};

const voiceDefaults: VoiceDeps = {
  unvoiced: (sessionId) => unvoicedLines(sql, sessionId),
  claim: (turnId) => claimVoicing(sql, turnId),
  speak: speakTurn,
  now: Date.now,
};

/**
 * Voice whatever is waiting, earliest air time first, until nothing is left
 * or the deadline passes. Every line is claimed first, so several jobs running
 * at once share the work instead of synthesizing the same line twice. A line
 * that fails stays claimed for a minute, so one bad line can't spin the loop.
 */
export async function voiceWaiting(sessionId: string, deadline: number, deps: VoiceDeps = voiceDefaults): Promise<number> {
  let voiced = 0;
  const tried = new Set<string>();
  while (deps.now() < deadline) {
    const next = (await deps.unvoiced(sessionId)).filter((id) => !tried.has(id));
    if (next.length === 0) break;
    for (const id of next) {
      if (deps.now() >= deadline) break;
      tried.add(id);
      if (!(await deps.claim(id))) continue;
      if (await deps.speak(id)) voiced += 1;
    }
  }
  return voiced;
}

/**
 * One pass of channel work: wake (lead-in), keep bumpers voiced, write the
 * next host segment when the queue runs low, and voice everything waiting.
 * Runs as a JOBS queue job (up to 15 minutes), not in after(), whose 30 s
 * budget used to cut voicing off and leave lines stuck without audio.
 */
export async function runChannel(opts: { wake: boolean; force?: boolean; ids?: ChannelIds }): Promise<void> {
  try {
    const ids = opts.ids ?? (await ensureChannel(sql));
    const state = await getState(sql);
    const deadline = Date.now() + VOICE_BUDGET_MS;
    if (opts.wake && state.enabled) {
      // Chat keeps 3 days; tidy up each time the channel starts.
      const { pruneChat } = await import("@/lib/live-chat");
      await pruneChat(sql).catch((err) => console.error(`[live-chat] prune: ${err instanceof Error ? err.message : String(err)}`));
      await wake(sql, ids, state);
    }
    await ensureBumpers(sql, ids, state.genre).catch((err) =>
      console.error(`[live-channel] bumpers: ${err instanceof Error ? err.message : String(err)}`),
    );
    // Write the next segment while voicing what's already queued, then voice
    // the new lines (and any bumper masters) with the time that's left.
    await Promise.all([
      voiceWaiting(ids.sessionId, deadline),
      topUp(sql, ids, await channelChat(), { force: opts.force || (opts.wake && state.enabled) }),
    ]);
    await voiceWaiting(ids.sessionId, deadline);
  } catch (err) {
    console.error(`[live-channel] ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Start a channel pass in the background: on the JOBS queue, or after() without one. */
export async function startChannel(opts: { wake: boolean; force?: boolean }): Promise<void> {
  await enqueueJob({ kind: "live-channel", wake: opts.wake, force: Boolean(opts.force) }, () => runChannel(opts));
}
