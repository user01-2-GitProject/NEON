-- F1: Add fact_check JSONB column to runs table
-- Stores both automatic model checks and council verdicts
comment on column runs.fact_check is '
  JSONB column storing fact-check results.
  Structure:
  {
    "automatic": { "notes": string, "model": string, "checked_at": timestamptz },
    "agent_notes": [  -- council persona notes (appended, not overwritten)
      { "kind": string, "model": string, "message": string, "added_sources": [string] }
    ],
    "verdict": "pass" | "fail",           -- unanimous council decision
    "grade": "A" | "B" | "C" | "D" | "F" -- auto-grade after council
  }
';

alter table runs add column if not exists fact_check jsonb;

-- Seed default so existing rows aren't null (will be overwritten by first write)
update runs set fact_check = '{"automatic": null, "agent_notes": [], "verdict": null, "grade": null}'::jsonb where fact_check is null;