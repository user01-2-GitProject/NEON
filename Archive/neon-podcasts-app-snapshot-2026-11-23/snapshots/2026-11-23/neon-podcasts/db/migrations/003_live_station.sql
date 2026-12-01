create table if not exists live_agents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  seat text not null unique,
  role text not null,
  system_prompt text not null,
  voice_id text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists live_sessions (
  id uuid primary key default gen_random_uuid(),
  topic text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create table if not exists live_turns (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references live_sessions(id) on delete cascade,
  speaker_type text not null check (speaker_type in ('user', 'agent')),
  agent_id uuid references live_agents(id) on delete set null,
  text text not null,
  sequence_no integer not null,
  created_at timestamptz not null default now(),
  unique (session_id, sequence_no)
);
create index if not exists idx_live_turns_session on live_turns(session_id, sequence_no);

insert into live_agents (name, seat, role, system_prompt, sort_order)
select seed.name, seed.seat, seed.role, seed.system_prompt, seed.sort_order
from (values
  ('Station Host', 'host', 'host', 'Keep the conversation clear, warm, and moving.', 0),
  ('The Analyst', 'analyst', 'analyst', 'Ground claims in careful reasoning and useful context.', 1),
  ('The Contrarian', 'contrarian', 'contrarian', 'Challenge assumptions respectfully and identify tradeoffs.', 2)
) as seed(name, seat, role, system_prompt, sort_order)
where not exists (select 1 from live_agents);
