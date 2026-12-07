-- NEON Plus on Google Play (subscriptions).
-- One row per Play purchase token. The token is bound to the NEON user who
-- first verified it, so a token can't be replayed onto a second account.
-- Entitlement lives here; users.is_subscriber is kept in step with it
-- (any live row => 1) so Live chat and the caps keep reading one flag.
create table play_subscriptions (
  purchase_token text primary key,
  user_id text not null references users(id) on delete cascade,
  product_id text not null,
  -- SubscriptionPurchaseV2.subscriptionState, or SUPERSEDED once a newer
  -- token names this one as its linkedPurchaseToken.
  state text not null,
  expires_at text,
  auto_renewing integer not null default 0,
  test_purchase integer not null default 0,
  linked_purchase_token text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index play_subscriptions_user on play_subscriptions (user_id, expires_at);

-- Users whose Plus came from Play, so the hourly sweep only clears flags it
-- set (a subscriber flag turned on by hand in Live chat moderation stays).
alter table users add column plus_source text;
