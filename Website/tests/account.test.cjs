const { test } = require("node:test");
const assert = require("node:assert/strict");

const USER = "11111111-1111-1111-1111-111111111111";
const EMAIL = "member@example.com";

test("deleting an account keeps its shows and cloned voices with NEON, and erases the rest of the person", async () => {
  const { useDriver, sql, getSql } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  const { deleteAccount } = require("../lib/account.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email) values (${USER}, ${EMAIL}), ('other', 'other@example.com')`;
  await sql`insert into shows (id, user_id, title, cadence, next_run_at) values ('mine', ${USER}, 'Same Name', 'daily', '2026-12-23T09:00:00Z'), ('theirs', 'other', 'Same Name', 'daily', '2026-12-23T09:00:00Z')`;
  await sql`insert into episodes (id, show_id, title, status) values ('ep', 'mine', 'One', 'published')`;
  await sql`insert into voice_clones (id, show_id, name, sample_key, sample_type, sample_bytes, consent_speaker, consent_statement, consent_by_user_id, consent_at)
    values ('v', 'mine', 'Sam', 'k', 'audio/wav', 1, 'Sam', 'yes', ${USER}, '2026-12-22')`;
  await sql`insert into subscriptions (subscriber_email, show_id) values (${EMAIL}, 'theirs')`;
  for (const k of ["fish_api_key:", "voice_openai:", "voice_assemblyai:", "voice_elevenlabs:", "my_voices:"]) {
    await sql`insert into app_settings (key, value) values (${k + USER}, 'x')`;
  }

  await deleteAccount(getSql(), USER, EMAIL);

  assert.deepEqual((await sql`select id from users`).map((u) => u.id), ["other"]);
  const [mine] = await sql`select user_id, cadence, next_run_at from shows where id = 'mine'`;
  assert.deepEqual({ ...mine }, { user_id: null, cadence: "manual", next_run_at: null });
  assert.equal((await sql`select id from episodes where show_id = 'mine'`).length, 1);
  assert.equal((await sql`select id from voice_clones where deleted_at is null`).length, 1);
  assert.equal((await sql`select cadence from shows where id = 'theirs'`)[0].cadence, "daily");
  assert.equal((await sql`select show_id from subscriptions`).length, 0);
  assert.equal((await sql`select key from app_settings where key like ${"%:" + USER}`).length, 0);
});

test("people are told their shows stay, where they make a show and before they delete", () => {
  const { readFileSync } = require("node:fs");
  for (const f of ["QuickShow", "ShowCard", "DeleteAccountPanel"]) assert.match(readFileSync(`components/${f}.tsx`, "utf8"), /SHOWS_STAY\}/, f);
  assert.match(readFileSync("app/terms/page.tsx", "utf8"), /id="your-shows"/);
});

test("owner account deletion is blocked to protect shared shows", async () => {
  const { accountDeletionBlock } = await import("../lib/account.ts");
  assert.deepEqual(accountDeletionBlock("owner", null), {
    status: 409,
    error: "Owners need to hand off or delete their shows before deleting the account.",
  });
});

test("agent token deletion is forbidden while mobile and cookie callers may proceed", async () => {
  const { accountDeletionBlock } = await import("../lib/account.ts");
  assert.deepEqual(accountDeletionBlock("member", "agent:research"), {
    status: 403,
    error: "An app key can't delete the account. Sign in on the website to do it.",
  });
  assert.equal(accountDeletionBlock("member", "mobile:phone"), null);
  assert.equal(accountDeletionBlock("member", null), null);
});
