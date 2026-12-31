-- What bots hand in for NEON Live, and what a person said about it. Only adds.
-- Needs 0030_machines.sql: a station bot hands things in with the same kind of key.

-- What a key is for. A station bot's key opens the station's door and nothing
-- else: it is never given a member's words to read.
alter table machines add column work text not null default 'voices';

create table station_items (
  id text primary key default (lower(hex(randomblob(16)))),
  -- Things handed in together share this.
  hand_in text not null,
  kind text not null check (kind in ('dj', 'line', 'order')),
  -- The DJ's name; for an order, the order's own name.
  name text not null,
  -- JSON, as lib/station-hand-in.ts checked it.
  body text not null,
  -- Things worth a second look, as a JSON list of sentences.
  flags text not null default '[]',
  -- Only approved ones can ever be heard.
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'turned_down', 'replaced')),
  -- What the person said: a word from station_words, and why.
  word text,
  reason text,
  -- Which bot, or null when a person pasted it.
  machine_id text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decided_at text
);
create index idx_station_items_state on station_items(state, kind, created_at);

-- The words the station and its bots use for what's good and bad about a break.
create table station_words (
  word text primary key,
  means text not null default '',
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
