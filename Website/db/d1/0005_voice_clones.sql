-- Cloned voices: a show's own host voices, spoken from a short recording of
-- the real person. The recording lives in R2 (neon-audio, key in sample_key,
-- never served publicly); this row is the record of it and of the consent.
--
-- Consent: whoever uploads the recording confirms the speaker agreed to have
-- their voice cloned for this show. The exact words they confirmed, who
-- confirmed them and when are kept here, and stay even after the voice is
-- removed (deleted_at is set and the recording itself is deleted).
create table if not exists voice_clones (
  id text primary key,
  show_id text not null references shows(id) on delete cascade,
  name text not null,
  sample_key text not null,
  sample_type text not null,
  sample_bytes integer not null,
  settings text not null default '{}',
  consent_speaker text not null,
  consent_statement text not null,
  consent_by_user_id text not null,
  consent_at text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at text
);
create index if not exists idx_voice_clones_show on voice_clones(show_id);
