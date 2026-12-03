-- NEON Live channel: one persistent live session that wakes when someone
-- opens /live and idles when the last viewer leaves. Host lines are queued
-- with an air time (the broadcast delay) and checked before they air.
alter table live_sessions add column if not exists is_channel boolean not null default false;
create unique index if not exists uq_live_sessions_channel on live_sessions(is_channel) where is_channel;

-- air_at null = airs immediately (people and agents speaking in the room).
alter table live_turns add column if not exists air_at timestamptz;
alter table live_turns add column if not exists dropped boolean not null default false;
alter table live_turns add column if not exists segment text;
create index if not exists idx_live_turns_air on live_turns(session_id, air_at) where air_at is not null;

-- Anonymous /live viewers (guests included), keyed by a random browser id.
create table if not exists live_channel_viewers (
  viewer_id text primary key check (length(viewer_id) between 8 and 64),
  last_seen_at timestamptz not null default now()
);
create index if not exists idx_live_channel_viewers_seen on live_channel_viewers(last_seen_at desc);

-- Single-row channel settings and the host's generation lock.
create table if not exists live_channel_state (
  id boolean primary key default true check (id),
  genre text not null default 'news',
  delay_seconds integer not null default 90 check (delay_seconds between 0 and 900),
  enabled boolean not null default true,
  woke_at timestamptz,
  generating_until timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);
insert into live_channel_state (id) values (true) on conflict (id) do nothing;
