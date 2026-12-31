const { test, before, mock } = require("node:test");
const assert = require("node:assert/strict");

// Google may open a published episode's transcript, and is told not to list it.
// Drafts and hidden shows answer guests like episodes that don't exist.
mock.module("../auth.ts", { namedExports: { auth: async () => null } });
mock.module("../lib/current-user.ts", { namedExports: { currentCaller: async () => null } });

const SHOW = "11111111-1111-4111-8111-111111111111";
const HIDDEN = "22222222-2222-4222-8222-222222222222";
const MAKER = "33333333-3333-4333-8333-333333333333";
const [OUT, DRAFT, SECRET, GONE] = [1, 2, 3, 4].map((n) => `aaaaaaaa-aaaa-4aaa-8aaa-00000000000${n}`);

before(async () => {
  const { useDriver, sql } = await import("../lib/db.ts");
  const { createSqliteClient } = await import("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email) values (${MAKER}, 'maker@example.com')`;
  await sql`insert into shows (id, user_id, title, rss_token, is_active) values (${SHOW}, ${MAKER}, 'Up', 'feedtoken1', 1)`;
  await sql`insert into shows (id, user_id, title, rss_token, is_active) values (${HIDDEN}, ${MAKER}, 'Hidden', 'feedtoken2', 0)`;
  const add = (id, show, status) => sql`insert into episodes (id, show_id, title, status, script) values (${id}, ${show}, 'An episode', ${status}, 'Hello there.')`;
  await add(OUT, SHOW, "published");
  await add(DRAFT, SHOW, "draft");
  await add(SECRET, HIDDEN, "published");
});

async function transcript(id) {
  const { GET } = await import("../app/api/episodes/[id]/script/route.ts");
  return GET(new Request(`https://example.test/api/episodes/${id}/script`), { params: Promise.resolve({ id }) });
}

test("a published transcript opens for a guest and says noindex", async () => {
  const res = await transcript(OUT);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-robots-tag"), "noindex");
  assert.match(await res.text(), /Hello there\./);
});

test("drafts, hidden shows and deleted episodes are not found for a guest", async () => {
  for (const id of [DRAFT, SECRET, GONE]) assert.equal((await transcript(id)).status, 404, id);
});
