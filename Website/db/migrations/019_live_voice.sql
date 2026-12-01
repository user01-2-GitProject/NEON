-- Per-turn audio is stored separately so text history remains available when
-- audio is cleaned up or synthesis fails.
alter table live_turns add column if not exists audio_status text not null default 'none'
  check (audio_status in ('none','pending','ready','failed'));
alter table live_turns add column if not exists audio_url text;
alter table live_turns add column if not exists audio_byte_size integer;
alter table live_turns add column if not exists voice text;
alter table live_participants add column if not exists voice text;
create index if not exists idx_live_turns_audio_pending on live_turns(session_id, seq) where audio_status = 'pending';
create table if not exists live_turn_audio (
  turn_id uuid primary key references live_turns(id) on delete cascade,
  content_type text not null default 'audio/mpeg',
  data bytea not null
);
