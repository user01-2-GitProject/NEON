-- Members' own voice keys and prepaid voice credit. Only adds. Nothing reads
-- the credit until it is switched on (lib/membership-plans.ts, creditOpen).

-- A member's own key for a voice service, sealed (lib/provider-secrets.ts). In
-- a table of their own, so reading the site's settings never brings them
-- along, they go with the account, and the nightly backup leaves them out: a
-- deleted key is gone everywhere.
create table member_voice_keys (
  user_id text not null references users(id) on delete cascade,
  provider text not null check (provider in ('openai', 'assemblyai', 'elevenlabs', 'fish')),
  sealed text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  primary key (user_id, provider)
);

-- Prepaid voice credit, one row per movement, never changed. micros are
-- millionths of a dollar: what is left is their sum. No link to users on
-- purpose: this is the record of money taken.
create table voice_credit (
  id text primary key,
  user_id text not null,
  kind text not null check (kind in ('topup', 'spend', 'back', 'refund')),
  micros integer not null check (micros <> 0 and (kind = 'refund' or (kind in ('topup', 'back')) = (micros > 0))),
  service text,
  characters integer,
  run_id text,
  -- Which piece of the recording this is: one tried again isn't paid for twice.
  piece text,
  -- The Stripe payment a top-up came from, and which a refund is of.
  payment text,
  livemode integer not null,
  month text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index idx_voice_credit_user on voice_credit(user_id, livemode, month);
create index idx_voice_credit_run on voice_credit(run_id);
create index idx_voice_credit_piece on voice_credit(piece);
create unique index idx_voice_credit_topup on voice_credit(payment) where kind = 'topup';
create index idx_voice_credit_payment on voice_credit(payment);

-- The most a member lets NEON spend of their credit in a month. Null: not set,
-- and then nothing can be spent.
alter table users add column voice_limit_cents integer check (voice_limit_cents is null or voice_limit_cents >= 0);

-- Which message is reading this run's next piece, and until when nobody else
-- may (lib/clone-render.ts). Queues can deliver a message twice.
alter table runs add column recorder text;
alter table runs add column recorder_until text;

-- The most of their credit a member agreed to for this episode, in micros.
alter table generation_charges add column voice_credit integer not null default 0;
