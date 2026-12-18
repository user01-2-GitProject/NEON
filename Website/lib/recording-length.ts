import { probeMp3Duration } from "@/lib/audio-splice";
import { estimateSecondsFromWords } from "@/lib/script-length";

/** The recording's real length (ffprobe) when it can be measured, else the
 * word estimate from the script. */
export async function recordingSeconds(audio: Buffer | Uint8Array, script: string): Promise<number> {
  const measured = await probeMp3Duration(Buffer.from(audio)).catch(() => null);
  return measured ? Math.round(measured) : estimateSecondsFromWords(script);
}

/** The real length, or null when it can't be measured (no script to fall back on). */
export async function measuredSeconds(audio: Buffer | Uint8Array): Promise<number | null> {
  const measured = await probeMp3Duration(Buffer.from(audio)).catch(() => null);
  return measured ? Math.round(measured) : null;
}
