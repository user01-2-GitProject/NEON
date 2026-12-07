-- NEON on Cloudflare D1 (SQLite). Fresh schema equal to Postgres schema.sql + migrations 002-023.
-- Conventions: ids are UUID text; timestamps are ISO-8601 UTC text ('2026-12-06T17:00:00.000Z');
-- booleans are 0/1; jsonb and arrays are JSON text. Large binaries live in R2, not here.
PRAGMA foreign_keys = ON;

create table users (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  email text unique,
  password_hash text,
  role text not null default 'member' check (role in ('owner','member')),
  owner_approved integer not null default 0,
  display_name text,
  username text,
  avatar_updated_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  is_subscriber integer not null default 0
);
create unique index users_username_lower_uq on users (lower(username)) where username is not null and trim(username) <> '';

create table user_avatars (
  user_id text primary key references users(id) on delete cascade,
  content_type text not null,
  data blob not null,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table api_tokens (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  token_hash text not null unique,
  label text not null,
  scope text not null check (scope in ('read_only','read_write')),
  created_by text not null references users(id) on delete cascade,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_used_at text,
  revoked_at text
);

create table shows (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  user_id text references users(id) on delete cascade,
  title text not null,
  description text not null default '',
  voice_id text,
  hosts text not null default '[]',
  narration_mode text not null default 'auto',
  cadence text not null default 'weekly',
  schedule_time text not null default '09:00',
  timezone text not null default 'UTC',
  target_minutes integer not null default 5,
  rss_token text not null default (lower(hex(randomblob(16)))),
  is_public integer not null default 0,
  image_url text,
  next_run_at text,
  is_active integer not null default 1,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  style_guide text not null default '',
  air_days text,
  video_url text,
  fact_check_council integer not null default 0,
  is_official integer not null default 0,
  slug text unique,
  feed_url text
);

create table show_briefings (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  show_id text not null references shows(id) on delete cascade,
  filename text not null,
  content_md text not null,
  is_active integer not null default 1,
  uploaded_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index idx_show_briefings_show_id on show_briefings(show_id);

create table show_pronunciations (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  show_id text not null references shows(id) on delete cascade,
  term text not null,
  say_as text not null,
  match_mode text not null default 'word' check (match_mode in ('word','substring')),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index idx_show_pronunciations_show_id on show_pronunciations(show_id);

create table episodes (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  show_id text not null references shows(id) on delete cascade,
  title text not null,
  script text not null default '',
  show_notes text not null default '',
  audio_url text,
  duration_seconds integer,
  byte_size integer,
  audio_content_type text not null default 'audio/mpeg',
  status text not null default 'draft',
  scheduled_for text,
  published_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  is_official integer not null default 0,
  guid text,
  image_url text
);
create index idx_episodes_show_id on episodes(show_id);
create unique index idx_episodes_scheduled_slot on episodes(show_id, scheduled_for) where scheduled_for is not null;
create unique index idx_episodes_guid on episodes(show_id, guid) where guid is not null;

create table episode_audio (
  episode_id text primary key references episodes(id) on delete cascade,
  content_type text not null default 'audio/mpeg',
  data blob not null
);

create table show_artwork (
  show_id text primary key references shows(id) on delete cascade,
  content_type text not null,
  data blob not null,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table app_settings (
  key text primary key,
  value text,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table runs (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  show_id text not null references shows(id) on delete cascade,
  episode_id text references episodes(id) on delete set null,
  status text not null default 'queued',
  briefing_snapshot text,
  model text,
  tts_provider text,
  cost_cents integer,
  error text,
  scheduled_for text,
  attempt_count integer not null default 0,
  next_attempt_at text,
  started_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  heartbeat_at text,
  finished_at text,
  fact_check text,
  script_qa text
);
create index idx_runs_show_id on runs(show_id);
create unique index idx_runs_scheduled_slot on runs(show_id, scheduled_for) where scheduled_for is not null;

create table episode_audio_chunks (
  run_id text not null references runs(id) on delete cascade,
  episode_id text not null references episodes(id) on delete cascade,
  chunk_index integer not null,
  content_type text not null,
  provider text not null,
  data blob not null,
  primary key (run_id, chunk_index)
);

create table subscriptions (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  subscriber_email text not null,
  show_id text not null references shows(id) on delete cascade,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique (subscriber_email, show_id)
);
create index idx_subscriptions_subscriber on subscriptions(subscriber_email);

create table push_tokens (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  user_id text not null references users(id) on delete cascade,
  device_id text not null,
  expo_push_token text not null unique,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at text
);
create index push_tokens_user_device_idx on push_tokens(user_id, device_id);

create table live_sessions (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  show_id text references shows(id) on delete set null,
  title text not null check (length(title) between 1 and 200),
  status text not null default 'scheduled' check (status in ('scheduled','live','ended')),
  created_by text references users(id) on delete set null,
  max_participants integer not null default 12 check (max_participants between 1 and 100),
  started_at text,
  ended_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  is_channel integer not null default 0
);
create index idx_live_sessions_status on live_sessions(status, created_at desc);
create unique index uq_live_sessions_channel on live_sessions(is_channel) where is_channel = 1;

create table live_participants (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  session_id text not null references live_sessions(id) on delete cascade,
  user_id text references users(id) on delete set null,
  token_id text references api_tokens(id) on delete set null,
  via text not null check (via in ('browser','token')),
  kind text not null check (kind in ('human','agent')),
  role text not null default 'listener' check (role in ('host','guest','listener')),
  display_name text not null check (length(display_name) between 1 and 40),
  voice text,
  muted integer not null default 0,
  removed integer not null default 0,
  joined_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  left_at text
);
create unique index uq_live_participants_browser on live_participants(session_id, user_id) where via = 'browser';
create unique index uq_live_participants_token on live_participants(session_id, token_id) where token_id is not null;

create table live_turns (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  session_id text not null references live_sessions(id) on delete cascade,
  participant_id text not null references live_participants(id),
  seq integer not null,
  kind text not null check (kind in ('speech','chat','system')),
  text text not null check (length(text) between 1 and 4000),
  audio_status text not null default 'none' check (audio_status in ('none','pending','ready','failed')),
  audio_url text,
  audio_byte_size integer,
  voice text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  air_at text,
  dropped integer not null default 0,
  segment text,
  unique (session_id, seq)
);
create index idx_live_turns_participant on live_turns(participant_id, created_at desc);
create index idx_live_turns_air on live_turns(session_id, air_at) where air_at is not null;
create index idx_live_turns_audio_pending on live_turns(session_id, seq) where audio_status = 'pending';

create table live_turn_audio (
  turn_id text primary key references live_turns(id) on delete cascade,
  content_type text not null default 'audio/mpeg',
  data blob not null
);

create table live_channel_state (
  id integer primary key default 1 check (id = 1),
  genre text not null default 'news',
  delay_seconds integer not null default 90 check (delay_seconds between 0 and 900),
  enabled integer not null default 1,
  woke_at text,
  generating_until text,
  last_error text,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table live_channel_viewers (
  viewer_id text primary key check (length(viewer_id) between 8 and 64),
  last_seen_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index idx_live_channel_viewers_seen on live_channel_viewers(last_seen_at desc);

create table live_chat_messages (
  id integer primary key autoincrement,
  session_id text not null references live_sessions(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 30),
  body text not null check (length(body) between 1 and 280),
  hidden integer not null default 0,
  aired_turn_id text references live_turns(id) on delete set null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index live_chat_messages_user_idx on live_chat_messages(user_id, created_at);
create index live_chat_messages_session_idx on live_chat_messages(session_id, id);
create index live_chat_messages_created_idx on live_chat_messages(created_at);

create table live_chat_mutes (
  user_id text primary key references users(id) on delete cascade,
  muted_until text,
  reason text
);
