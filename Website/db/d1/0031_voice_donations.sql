-- Members giving their voice to NEON (lib/voice-donation.ts). Only adds.
-- Nothing here is used until VOICE_DONATIONS is set (lib/voice-donation-door.ts).
-- Sound is never in the database, so it is never in a backup.

create table voice_donations (
  -- 32 hex characters, made by the website: also the name of its folder.
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  -- recording: only the donor has heard it. waiting: given, a person has to listen.
  -- in_use: members can pick it. The last two: the sound is gone.
  status text not null default 'recording' check (status in ('recording', 'waiting', 'in_use', 'paused', 'turned_down', 'taken_back')),
  -- The name people see, a few words on how it sounds, and which kind of voice stands in for it.
  credit text,
  sound text,
  stand_in text not null default 'woman' check (stand_in in ('man', 'woman')),
  -- What the donor keeps it out of (LIMITS in lib/voice-donation-words.ts), as a JSON list.
  limits text not null default '[]',
  -- The lines to read, as JSON: [{ text, state, tries }].
  lines text not null default '[]',
  -- The finished sample of the copy: its file name.
  copy_piece text,
  -- Two switches: only who paused it can start it again.
  donor_paused integer not null default 0,
  paused_by text check (paused_by in ('report', 'neon')),
  -- Why it was turned down.
  why text,
  last_contact_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  donated_at text,
  reviewed_at text,
  ended_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- One voice each.
create unique index idx_voice_donations_one on voice_donations(user_id) where status not in ('turned_down', 'taken_back');
create index idx_voice_donations_status on voice_donations(status);

-- What was signed, word for word. Kept after the voice and the account are gone:
-- it is the proof that the person said yes. No sound, and no link that deletes it.
create table donation_agreements (
  id text primary key default (lower(hex(randomblob(16)))),
  donation_id text not null,
  user_id text not null,
  signed_name text not null,
  state text not null,
  version text not null,
  wording text not null,
  signed_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ended_at text,
  ended_why text
);
create index idx_donation_agreements_donation on donation_agreements(donation_id);

create table donation_reports (
  id text primary key default (lower(hex(randomblob(16)))),
  -- No link: an episode that is out can be reported after its voice and donor are gone.
  donation_id text not null,
  episode_id text,
  reason text not null,
  note text,
  -- Null when the person wasn't signed in.
  user_id text,
  -- It paused the voice at once.
  stopped integer not null default 0,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  done_at text
);
create index idx_donation_reports_open on donation_reports(done_at, donation_id);

-- Folders of sound that have to go. A row stays open until the folder was found
-- empty some minutes after it was asked for, so nothing that was still being
-- saved is left behind. Outlives the donation and the account.
create table donation_wipes (
  donation_id text primary key,
  asked_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  tried_at text,
  done_at text
);

-- However a donation goes, with its account too, its folder goes after it.
create trigger voice_donation_gone after delete on voice_donations begin
  insert or replace into donation_wipes (donation_id) values (old.id);
  update donation_agreements set ended_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), ended_why = 'the account was deleted' where donation_id = old.id and ended_at is null;
end;

-- A machine that can copy a voice from a clip the website sends along.
alter table machines add column copies integer not null default 0;
