-- NEON Light and NEON Glow bought on the website with Stripe.
-- One Stripe customer per user and mode: ids from a sandbox don't exist in
-- live mode, so switching keys must not reuse them.
create table stripe_customers (
  customer_id text primary key,
  user_id text not null references users(id) on delete cascade,
  livemode integer not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique (user_id, livemode)
);

-- Copied from Stripe on every webhook. users.is_subscriber (Glow),
-- users.is_lights (Light) and users.plus_source follow it (lib/entitlements.ts).
create table stripe_subscriptions (
  subscription_id text primary key,
  user_id text not null references users(id) on delete cascade,
  customer_id text not null,
  plan text not null check (plan in ('light', 'glow')),
  status text not null,
  period_end text,
  ends_at text,
  livemode integer not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index stripe_subscriptions_user on stripe_subscriptions (user_id);
