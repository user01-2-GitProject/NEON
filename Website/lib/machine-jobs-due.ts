// Is anything in the machines' line? Checked every minute by worker.ts, which
// can't load lib/machine-jobs.ts itself. The line is empty most of the time.
export const MACHINE_JOBS_DUE_SQL = `select 1 as due from machine_jobs limit 1`;
