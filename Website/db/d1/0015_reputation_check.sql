-- Reputation manager: store the quality-gate result on each run.
ALTER TABLE runs ADD COLUMN reputation_check TEXT;
