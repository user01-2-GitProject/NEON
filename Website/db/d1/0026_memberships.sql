-- The four memberships (lib/membership-plans.ts). Only adds: nothing is
-- changed or removed, and nothing reads these until memberships are switched on.

-- A membership given by hand. Null: worked out from what the person bought.
alter table users add column membership text check (membership is null or membership in ('listener', 'creator', 'producer', 'network'));
alter table users add column membership_since text;

-- The new plans bought through Stripe. The old `plan` column allows only light
-- and glow, so a new plan is stored as glow there and by its own name here.
-- anchor_at is the day its month starts on.
alter table stripe_subscriptions add column tier text check (tier is null or tier in ('creator', 'producer', 'network'));
alter table stripe_subscriptions add column anchor_at text;

-- One row per episode a member asks for. Rows are never changed: whether an
-- episode still counts is worked out from its run (lib/membership.ts). There is
-- no link to runs on purpose, so deleting a show doesn't hand back what it used.
create table generation_charges (
  run_id text primary key,
  user_id text not null references users(id) on delete cascade,
  kind text not null check (kind in ('standard', 'premium')),
  day text not null,
  minutes integer not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index idx_generation_charges_user on generation_charges(user_id, kind, day);

-- Standard episodes wait their turn: status 'queued' with queued_at set.
alter table runs add column resources text check (resources is null or resources in ('free', 'premium'));
alter table runs add column queued_at text;
create index idx_runs_free_queue on runs(status, queued_at) where resources = 'free';
