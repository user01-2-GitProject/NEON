-- Scheduled lives (PLAN.md L1): jimmy, Matt or an agent they ask sets a live
-- for a time from the message board. The every-minute timer puts it on air at
-- starts_at and ends it after length_minutes. The topic feeds the hosts (L2).
alter table live_sessions add column starts_at text;
alter table live_sessions add column length_minutes integer check (length_minutes is null or length_minutes between 15 and 240);
alter table live_sessions add column topic text check (topic is null or length(topic) <= 200);
alter table live_sessions add column forum_thread_id text references forum_threads(id) on delete set null;
create index if not exists idx_live_sessions_starts on live_sessions(status, starts_at) where starts_at is not null;
