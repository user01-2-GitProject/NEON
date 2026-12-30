import { sql } from "@/lib/db";
import { waitAgain } from "@/lib/free-queue";
import { outOfFreeCapacity } from "@/lib/resources";
import { captureServerException } from "@/sentry.server.config";

export async function runGenerationInBackground(runId: string, generate: () => Promise<unknown>): Promise<void> {
  try {
    await generate();
  } catch (err) {
    // A standard episode that found no free AI waits its turn again.
    if (outOfFreeCapacity(err) && (await waitAgain(sql, runId, "The free AI was busy."))) return;
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[generation] run ${runId} failed: ${reason}`);
    // The route already answered 202, so its sanitizeError can never see
    // this failure — report here or a failed background generation is
    // invisible in Sentry. Context stays fixed: a per-run tag value
    // would explode Sentry tag cardinality; the run id is in the log
    // line and the runs row.
    captureServerException(err, "background generation");
    await sql`
      update runs set status = 'failed', error = ${reason}, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${runId} and status = 'running' and model is null
    `;
  }
}

