import {liveAgentKey} from "@/lib/live-providers";
// Server wiring for the NEON Live channel: model access and voicing.
import { sql } from "@/lib/db";
import { resolveLlmConfig } from "@/lib/settings";
import { speakTurn } from "@/lib/live-voice";
import { enqueueJob } from "@/lib/jobs";
import { captureServerException } from "@/sentry.server.config";
import {
  activeViewers,
  CHANNEL_PASS_KEY,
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
  // An owner who swaps to the backup moves every OpenRouter call, LIVE too. When
  // the site moved by itself only the main key ran out: LIVE's own key goes on.
  if (config.openRouterKeySlot === "backup" && !config.openRouterMovedItself) {
    return config.openRouterApiKey ? openRouterChat(config.openRouterApiKey) : null;
  }
  const liveKey = await liveAgentKey();
  if (liveKey) return openRouterChat(liveKey);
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
  shouldContinue?: () => Promise<boolean>;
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
      if (deps.shouldContinue && !(await deps.shouldContinue())) return voiced;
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
export async function runChannel(opts: { wake: boolean; force?: boolean; ids?: ChannelIds; lease?: string }): Promise<void> {
  try {
    if (opts.lease) {
      const claimed = await sql`
        select key from app_settings where key = ${CHANNEL_PASS_KEY} and value = ${opts.lease}
          and value > strftime('%Y-%m-%dT%H:%M:%fZ','now')
      `;
      if (!claimed.length) return;
    }
    const ids = opts.ids ?? (await ensureChannel(sql));
    const state = await getState(sql);
    if (!state.enabled || !(await activeViewers(sql))) return;
    const deadline = Date.now() + VOICE_BUDGET_MS;
    const deps: VoiceDeps = {
      ...voiceDefaults,
      shouldContinue: async () => (await getState(sql)).enabled && (await activeViewers(sql)) > 0,
    };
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
      voiceWaiting(ids.sessionId, deadline, deps),
      topUp(sql, ids, await channelChat(), { force: opts.force || (opts.wake && state.enabled) }),
    ]);
    await voiceWaiting(ids.sessionId, deadline, deps);
  } catch (err) {
    console.error(`[live-channel] ${err instanceof Error ? err.message : String(err)}`);
    // The queue job route answers { ok: true } either way and the heartbeat
    // only logs, so this funnel is the only place a dead channel pass can
    // reach Sentry. Stable context: no session/lease values in the tag.
    captureServerException(err, "live channel pass");
  } finally {
    if (opts.lease) await releasePass(opts.lease);
  }
}

async function releasePass(lease: string) {
  await sql`delete from app_settings where key = ${CHANNEL_PASS_KEY} and value = ${lease}`;
}

/** Allow one queued or running pass, with expiry so a crashed worker recovers. */
export async function startChannel(opts: { wake: boolean; force?: boolean }): Promise<void> {
  const [state, viewers] = await Promise.all([getState(sql), activeViewers(sql)]);
  if (!state.enabled || !viewers) return;
  const lease = new Date(Date.now() + VOICE_BUDGET_MS + 45_000).toISOString();
  const claim = await sql`
    insert into app_settings (key, value) values (${CHANNEL_PASS_KEY}, ${lease})
    on conflict (key) do update set value = excluded.value
    where app_settings.value <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
    returning key
  `;
  if (!claim.length) return;
  try {
    await enqueueJob(
      { kind: "live-channel", wake: opts.wake, force: Boolean(opts.force), lease },
      () => runChannel({ ...opts, lease }),
    );
  } catch (err) {
    await releasePass(lease);
    throw err;
  }
}
