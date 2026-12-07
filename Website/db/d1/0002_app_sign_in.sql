-- App sign-in (Phase 2).
-- Browser sign-in hands the app a one-time code, never a token. The app trades
-- it for a token at /api/auth/mobile/exchange with the PKCE verifier only it
-- knows, so a link or app that intercepts the redirect gets nothing usable.
create table app_connect_codes (
  code_hash text primary key,
  user_id text not null references users(id) on delete cascade,
  email text not null,
  challenge text not null,
  expires_at text not null,
  used_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index app_connect_codes_expires on app_connect_codes (expires_at);

-- Email sign-in: a 6-digit code mailed to the address. Hashed with the server
-- secret; 10 minutes to use it, 5 wrong tries and it's burned.
create table email_login_codes (
  id text primary key default (lower(hex(randomblob(16)))),
  email text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at text not null,
  used_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index email_login_codes_email on email_login_codes (email, created_at);
