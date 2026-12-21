-- Every staff/owner moderation action (hide, restore, mute), with what it
-- replaced, so any hide can be undone and Jimmy can see who did what.
create table if not exists moderation_actions (
  id integer primary key autoincrement,
  actor_user_id text,
  action text not null,
  target_type text not null,
  target_id text not null,
  reason text,
  prior text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists idx_moderation_actions_target on moderation_actions(target_type, target_id, id);
