// The "audio" Cloudflare Container (containers/audio): ffmpeg, ffprobe and the
// free Edge voices, which need Node APIs the Worker runtime doesn't have.
// Returns null outside Workers (tests, local Node), where callers use the
// local binaries and packages directly.
//
// Each job lane (lib/jobs.ts) has a container of its own, so two episodes don't
// share one small processor.
import { AsyncLocalStorage } from "node:async_hooks";

const lane = new AsyncLocalStorage<number>();
export function inLane<T>(n: number | undefined, work: () => Promise<T>): Promise<T> {
  return lane.run(n ?? 1, work);
}
/** The lane this work is running in, if it came from a queue. */
export const currentLane = () => lane.getStore() as 1 | 2 | undefined;

export type AudioTools = { fetch(input: string, init?: RequestInit): Promise<Response> };

export async function audioTools(): Promise<AudioTools | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const ns = (env as unknown as { AUDIO_TOOLS?: { idFromName(n: string): unknown; get(id: unknown): AudioTools } }).AUDIO_TOOLS;
    return ns ? ns.get(ns.idFromName(lane.getStore() === 2 ? "audio-2" : "audio")) : null;
  } catch {
    return null;
  }
}
