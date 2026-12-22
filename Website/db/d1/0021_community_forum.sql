-- Community message board: discussion threads and their replies.
create table forum_threads (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  user_id text not null references users(id) on delete cascade,
  category text not null default 'general',
  title text not null,
  body text not null,
  pinned integer not null default 0,
  hidden integer not null default 0,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at text
);
create index forum_threads_activity_idx on forum_threads (coalesce(updated_at, created_at) desc);

create table forum_replies (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  thread_id text not null references forum_threads(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  body text not null,
  hidden integer not null default 0,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at text
);
create index forum_replies_thread_idx on forum_replies (thread_id, created_at);
