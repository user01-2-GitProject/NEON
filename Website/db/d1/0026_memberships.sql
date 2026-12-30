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

-- One row per episode a member asks for. Whether it still counts is worked out
-- from its run (the view below). There is no link to runs on purpose, so
-- deleting a show doesn't hand back what it used: the trigger below writes down
-- where the episode stood just before its run goes.
create table generation_charges (
  run_id text primary key,
  user_id text not null references users(id) on delete cascade,
  kind text not null check (kind in ('standard', 'premium')),
  day text not null,
  minutes integer not null,
  voice_minutes integer not null default 0, -- read in a cloned voice
  settled text check (settled in ('used', 'cancelled', 'back')),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index idx_generation_charges_user on generation_charges(user_id, kind, day);

-- What each of those episodes counts for today. An episode that was never
-- written is given back. So is a premium one cancelled within two minutes. A
-- cancelled standard one is counted by lib/membership.ts, which gives back the
-- first few a day. A finished episode counts its real minutes, never more than
-- were set aside for it.
create view generation_use as
select g.run_id, g.user_id, g.kind, g.day, g.created_at,
  case when r.status = 'done' and e.duration_seconds is not null
    then min(g.minutes, (e.duration_seconds + 59) / 60) else g.minutes end as minutes,
  case when r.status = 'done' and e.duration_seconds is not null
    then min(g.voice_minutes, (e.duration_seconds + 59) / 60) else g.voice_minutes end as voice_minutes,
  case
    when g.settled is not null then g.settled
    when r.status = 'skipped' or (r.status = 'failed' and r.model is null) then 'back'
    when r.status = 'cancelled' and g.kind = 'standard' then 'cancelled'
    when r.status = 'cancelled' and (julianday(r.finished_at) - julianday(g.created_at)) * 1440 < 2 then 'back'
    else 'used'
  end as state
from generation_charges g
left join runs r on r.id = g.run_id
left join episodes e on e.id = r.episode_id;

create trigger generation_charge_settled before delete on runs
begin
  update generation_charges set settled = (select state from generation_use where run_id = old.id)
  where run_id = old.id and settled is null;
end;

-- Letters read out by a cloned voice, or a paid one on NEON's key, for the job 'voice'.
alter table llm_calls add column characters integer;

-- What each member's episode cost to make. Kept by member even after a show is
-- deleted. Members' voice charges can be worked out from the characters.
create view member_costs as
select g.user_id, g.run_id, g.kind, g.created_at,
  coalesce((select sum(c.usd) from llm_calls c where c.run_id = g.run_id), 0) as ai_usd,
  coalesce((select sum(c.characters) from llm_calls c where c.run_id = g.run_id), 0) as voice_characters
from generation_charges g;

-- Standard episodes wait their turn: status 'queued' with queued_at set.
alter table runs add column resources text check (resources is null or resources in ('free', 'premium'));
alter table runs add column queued_at text;
create index idx_runs_free_queue on runs(status, queued_at) where resources = 'free';
