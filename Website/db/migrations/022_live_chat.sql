-- NEON Live chat: listeners type, everyone reads. Posting is for subscribers
-- (and owners). Messages are kept 3 days, then the cleanup deletes them.

-- No billing yet: owners switch this on per account until it exists.
alter table users add column if not exists is_subscriber boolean not null default false;

create table if not exists live_chat_messages (
  id bigserial primary key,
  session_id uuid not null references live_sessions(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 30),
  body text not null check (length(body) between 1 and 280),
  hidden boolean not null default false,
  aired_turn_id uuid references live_turns(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists live_chat_messages_session_idx on live_chat_messages (session_id, id); -- feed reads newest by id
create index if not exists live_chat_messages_created_idx on live_chat_messages (created_at); -- 3-day cleanup
create index if not exists live_chat_messages_user_idx on live_chat_messages (user_id, created_at); -- rate limit

create table if not exists live_chat_mutes (
  user_id uuid primary key references users(id) on delete cascade,
  muted_until timestamptz,
  reason text
);
