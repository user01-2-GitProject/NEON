-- Who wants an email about the next big project (lib/email-list.ts).
-- A row exists only once someone has answered: 'on' (they said yes) or 'off'
-- (they said no, or left). Existing members get no row here on purpose: they
-- are asked, never added. consent_text keeps the exact words they agreed to.
create table email_list (
  email text primary key,
  status text not null check (status in ('on', 'off')),
  -- The secret in their one-click "take me off" link.
  token text not null unique default (lower(hex(randomblob(16)))),
  source text not null,
  consent_text text,
  opted_in_at text,
  opted_out_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index idx_email_list_status on email_list(status);
