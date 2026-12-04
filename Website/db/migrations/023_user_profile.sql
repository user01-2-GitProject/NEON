-- Account profile fields (mobile + website). Avatar bytes stored separately.
alter table users add column if not exists display_name text;
alter table users add column if not exists username text;
alter table users add column if not exists avatar_updated_at timestamptz;

-- Usernames are optional, but when set must be unique case-insensitively.
create unique index if not exists users_username_lower_uq
  on users (lower(username))
  where username is not null and btrim(username) <> '';

create table if not exists user_avatars (
  user_id      uuid primary key references users(id) on delete cascade,
  content_type text not null,
  data         bytea not null,
  updated_at   timestamptz not null default now()
);
