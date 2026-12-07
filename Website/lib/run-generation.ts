import { sql } from "@/lib/db";
import { captureServerException } from "@/sentry.server.config";

export async function runGenerationInBackground(runId: string, generate: () => Promise<unknown>): Promise<void> {
  try {
    await generate();
  } catch (err) {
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
      where id = ${runId} and status = 'running'
    `;
  }
}

