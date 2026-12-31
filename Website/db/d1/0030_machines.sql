-- NEON's own machines and the line of voice work they take from the website.
-- Only adds. Nothing joins the line until a show is on the list in Settings
-- (machineShows in lib/membership-plans.ts).

-- One row per computer. Its key is kept as a fingerprint, never as itself.
create table machines (
  id text primary key default (lower(hex(randomblob(16)))),
  name text not null,
  key_hash text not null unique,
  enabled integer not null default 1,
  -- Seconds a piece has waited before this machine helps. 0 goes first.
  helps_after integer not null default 0,
  -- The voices it said it has, as a JSON list of names.
  voices text not null default '[]',
  last_seen_at text,
  -- When it last sent back a finished piece.
  last_done_at text,
  -- It dropped a piece: nothing for it until then.
  resting_until text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- One row per piece of a recording that a machine has to read. The rows go when
-- the recording is finished or read by someone else.
create table machine_jobs (
  id text primary key default (lower(hex(randomblob(16)))),
  -- Whose piece it is: the recording's id and the piece's (lib/episode-pieces.ts).
  recording text not null,
  piece text not null,
  position integer not null,
  episode_id text not null,
  voice text not null,
  text text not null,
  state text not null default 'waiting' check (state in ('waiting', 'taken', 'saving', 'done')),
  -- Which machine has it, the one-time word that lets it hand the piece in, and until when.
  machine_id text,
  claim text,
  taken_until text,
  tries integer not null default 0,
  done_at text,
  -- The job (lib/jobs.ts) that carries on with the recording, and whether
  -- everything else is finished and it is waiting to be sent.
  resume text not null,
  parked integer not null default 0,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique (recording, piece)
);
create index idx_machine_jobs_line on machine_jobs(state, created_at, position);
