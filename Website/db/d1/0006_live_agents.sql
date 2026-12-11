-- NEON Live agents: an AI guest an owner adds to a live session from the live
-- window. Each agent is a live_participants row (kind 'agent', role 'guest')
-- plus a config row here. It reads the room's recent turns and answers with an
-- OpenAI-compatible chat model from OpenAI or AssemblyAI's LLM Gateway; its
-- line is a normal speech turn, so the existing voice pipeline reads it.
create table if not exists live_agents (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  session_id text not null references live_sessions(id) on delete cascade,
  participant_id text not null references live_participants(id) on delete cascade,
  provider text not null check (provider in ('openai', 'assemblyai')),
  model text not null,
  voice text,
  persona text not null default '',
  enabled integer not null default 1,
  last_seq integer not null default 0,
  last_reply_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create unique index if not exists uq_live_agents_participant on live_agents(participant_id);
create index if not exists live_agents_session_idx on live_agents(session_id);
