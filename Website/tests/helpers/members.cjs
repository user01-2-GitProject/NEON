// A fresh database with members and shows in it, for the membership tests.
const { sql, useDriver } = require("../../lib/db.ts");
const { createSqliteClient } = require("../../lib/db-sqlite.ts");
const { saveMembershipConfig } = require("../../lib/membership.ts");

/** `settings`: changes to the membership settings. They are switched on here. */
exports.fresh = async (settings = {}) => {
  process.env.OWNER_EMAILS = "boss@example.com";
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role, owner_approved) values ('ann', 'ann@example.com', 'member', 0), ('bo', 'bo@example.com', 'member', 0), ('boss', 'boss@example.com', 'owner', 1)`;
  const saved = await saveMembershipConfig({ live: true, ...settings });
  if (saved.error) throw new Error(saved.error);
  return sql;
};

let shows = 0;
exports.addShow = async (owner, over = {}) => {
  const { minutes = 10, voice = null, hosts = [] } = over;
  const id = `show-${++shows}`;
  await sql`insert into shows (id, title, description, user_id, target_minutes, voice_id, hosts) values (${id}, ${id}, 'A show', ${owner}, ${minutes}, ${voice}, ${JSON.stringify(hosts)})`;
  return id;
};

exports.finish = (runId, status, over = {}) =>
  sql`update runs set status = ${status}, model = ${over.model ?? null}, finished_at = ${over.at ?? new Date().toISOString()} where id = ${runId}`;
