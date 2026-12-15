-- Plays counted by NEON itself (jimmy, 2026-12-15). NEON hosts every
-- episode's audio, so the website player, Apple Podcasts, Spotify and every
-- other app fetch the mp3 from us; each listener counts once per episode per
-- day (the usual podcast-host rule). `listener` is a one-way hash of the
-- request's IP + app + day, never the raw IP. `source` is the app that played it.
create table if not exists episode_plays (
  episode_id text not null references episodes(id) on delete cascade,
  day text not null,
  listener text not null,
  source text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  primary key (episode_id, day, listener)
);
create index if not exists idx_episode_plays_episode on episode_plays(episode_id);

-- Where else a show can be heard: its Apple Podcasts and Spotify pages, shown
-- as "Listen on" buttons beside the NEON player. Null until the owner pastes them.
alter table shows add column apple_podcasts_url text;
alter table shows add column spotify_url text;
