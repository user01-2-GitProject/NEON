-- Recorded lives (PLAN.md L3/L4): jimmy screen-records a live, crops it and
-- uploads the video. It stays a draft until an owner approves it; then it
-- shows on the LIVE tab under "Previously recorded live" for everyone.
-- The video and its picture live in R2 (AUDIO bucket, replays/<id>/...).
-- Nothing here is ever deleted by the app: "Hide" puts it back to draft.
create table if not exists live_replays (
  id text primary key default (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  session_id text references live_sessions(id) on delete set null,
  title text not null check (length(title) between 1 and 120),
  topic text check (topic is null or length(topic) <= 200),
  recorded_on text,
  duration_seconds integer check (duration_seconds is null or duration_seconds between 1 and 86400),
  status text not null default 'uploading' check (status in ('uploading', 'draft', 'approved')),
  content_type text not null,
  byte_size integer not null check (byte_size between 1 and 10737418240),
  upload_id text,
  has_poster integer not null default 0,
  created_by text references users(id) on delete set null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  approved_at text
);
create index if not exists idx_live_replays_status on live_replays(status, recorded_on desc, created_at desc);
