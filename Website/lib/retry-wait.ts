import { VoiceCreditError } from "@/lib/voice-credit";

// The free Microsoft voices sometimes drop every stream for some minutes, so
// those tries are spread over about a quarter of an hour. Anything else (a
// missing key, no credit) won't mend itself and is told to the person soon.
const FREE_VOICE_WAITS = [30, 120, 300, 600];
const OTHER_WAITS = [30, 30];

/** Seconds to wait before trying a failed piece of a recording again, or null
 * when it has had all its tries. `failed` counts the failures so far, from 1. */
export function retryWait(failed: number, err: unknown): number | null {
  // Voice credit doesn't come back by waiting.
  if (err instanceof VoiceCreditError) return null;
  const reason = err instanceof Error ? err.message : String(err);
  const waits = reason.includes("Free voice failed") && !reason.includes("isn't connected") ? FREE_VOICE_WAITS : OTHER_WAITS;
  return waits[failed - 1] ?? null;
}
