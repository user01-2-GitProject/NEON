-- The account part of Settings (lib/account-codes.ts, lib/account-settings.ts). Only adds.

-- Which Google account signs in here, so changing the email doesn't lock anyone out.
alter table users add column google_sub text;
create unique index users_google_sub_uq on users (google_sub) where google_sub is not null;
-- "Log out everywhere": website sign-ins from before this moment no longer count.
alter table users add column sessions_ended_at text;
-- Null: use the browser's own.
alter table users add column timezone text;
alter table users add column notifications_off integer not null default 0;
-- They took their picture off: the next Google sign-in must not put Google's back.
alter table users add column avatar_removed integer not null default 0;

-- NEON keeps no passwords. Before an email change or a deletion we send a
-- 6-digit code instead. Apart from email_login_codes, so a code for one can
-- never be used for the other.
create table account_codes (
  id text primary key default (lower(hex(randomblob(16)))),
  user_id text not null references users(id) on delete cascade,
  purpose text not null check (purpose in ('delete', 'email_old', 'email_new')),
  email text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at text not null,
  used_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index account_codes_user on account_codes (user_id, purpose, created_at);
