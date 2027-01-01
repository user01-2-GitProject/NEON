-- Tall video clips an owner put on NEON's home page (lib/clips.ts). Only adds.
-- The video is in R2 at clips/<id>, and its still picture at clips/<id>-still.
create table clips (
  id text primary key,
  episode_id text not null references episodes(id) on delete cascade,
  byte_size integer not null,
  has_still integer not null default 0,
  created_by text references users(id) on delete set null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- Taken off the page. The video is kept.
  hidden_at text
);
create index idx_clips_shown on clips(created_at) where hidden_at is null;
create index idx_clips_episode on clips(episode_id);
