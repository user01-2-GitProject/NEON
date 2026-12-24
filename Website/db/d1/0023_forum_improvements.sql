-- Forum improvements: separate edit and activity times, reports, and thread visits.

alter table forum_threads add column edited_at text;
alter table forum_threads add column last_activity_at text;
alter table forum_replies add column edited_at text;

update forum_threads set last_activity_at = coalesce(updated_at, created_at) where last_activity_at is null;

create index if not exists forum_threads_last_activity_idx on forum_threads (coalesce(last_activity_at, updated_at, created_at) desc);

-- Listener reports. One report per person per post.
create table if not exists forum_reports (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  reporter_id text not null references users(id) on delete cascade,
  target_type text not null check (target_type in ('thread', 'reply')),
  target_id text not null,
  reason text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create unique index if not exists forum_reports_unique_idx on forum_reports (reporter_id, target_type, target_id);
create index if not exists forum_reports_target_idx on forum_reports (target_type, target_id);

-- When a signed-in reader last opened a thread, so the board can mark new replies.
create table if not exists forum_thread_visits (
  user_id text not null references users(id) on delete cascade,
  thread_id text not null references forum_threads(id) on delete cascade,
  seen_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  primary key (user_id, thread_id)
);
