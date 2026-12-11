-- NEON Live agents: an AI guest an owner adds to a live session from the live
-- window. Each agent is a live_participants row (kind 'agent', role 'guest')
-- plus a config row here. It reads the room's recent turns and answers with an
-- OpenAI-compatible chat model from OpenAI or AssemblyAI's LLM Gateway; its
-- line is a normal speech turn, so the existing voice pipeline reads it.
create table if not exists live_agents (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references live_sessions(id) on delete cascade,
  participant_id uuid not null references live_participants(id) on delete cascade,
  provider text not null check (provider in ('openai', 'assemblyai')),
  model text not null,
  voice text,
  persona text not null default '',
  enabled boolean not null default true,
  last_seq bigint not null default 0,
  last_reply_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists uq_live_agents_participant on live_agents(participant_id);
create index if not exists live_agents_session_idx on live_agents(session_id);
