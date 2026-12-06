// The "audio" Cloudflare Container (containers/audio): ffmpeg, ffprobe and the
// free Edge voices, which need Node APIs the Worker runtime doesn't have.
// Returns null outside Workers (tests, local Node), where callers use the
// local binaries and packages directly.
export type AudioTools = { fetch(input: string, init?: RequestInit): Promise<Response> };

export async function audioTools(): Promise<AudioTools | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const ns = (env as unknown as { AUDIO_TOOLS?: { idFromName(n: string): unknown; get(id: unknown): AudioTools } }).AUDIO_TOOLS;
    return ns ? ns.get(ns.idFromName("audio")) : null;
  } catch {
    return null;
  }
}
