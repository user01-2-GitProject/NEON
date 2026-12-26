// Community message board: threads and replies stored in D1.
// Anyone may read; any signed-in user may post. Authors edit and delete their
// own posts; owners can pin, hide and remove any post.
import type { Caller } from "@/lib/current-user";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const THREAD_TITLE_MAX = 120;
export const THREAD_BODY_MAX = 10000;
export const REPLY_BODY_MAX = 5000;
export const PAGE_SIZE = 50;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CATEGORIES = [
  { slug: "general", label: "General" },
  { slug: "shows", label: "Shows & episodes" },
  { slug: "ideas", label: "Ideas" },
  { slug: "help", label: "Help" },
  // Scheduled lives post here (PLAN.md L1); members ask questions ahead of time.
  { slug: "live", label: "Live" },
] as const;

export type ForumCategory = (typeof CATEGORIES)[number]["slug"];

export class ForumError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function categoryLabel(slug: string): string {
  return CATEGORIES.find((c) => c.slug === slug)?.label ?? slug;
}

export function isCategory(value: unknown): value is ForumCategory {
  return typeof value === "string" && CATEGORIES.some((c) => c.slug === value);
}

export function canModerate(caller: Pick<Caller, "role" | "ownerApproved">): boolean {
  return caller.role === "owner" && caller.ownerApproved === true;
}

export type ForumThread = {
  id: string;
  user_id: string;
  category: string;
  title: string;
  body: string;
  pinned: boolean;
  hidden: boolean;
  created_at: string;
  updated_at: string | null;
  author: string;
  reply_count: number;
};

export type ForumReply = {
  id: string;
  thread_id: string;
  user_id: string;
  body: string;
  hidden: boolean;
  created_at: string;
  updated_at: string | null;
  author: string;
};

function fields(body: unknown): Record<string, unknown> {
  return body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

function checkTitle(value: unknown): string {
  const title = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!title) throw new ForumError("Add a title.", 400);
  if (title.length > THREAD_TITLE_MAX) throw new ForumError(`Titles are up to ${THREAD_TITLE_MAX} characters.`, 400);
  return title;
}

function checkCategory(value: unknown): string {
  if (!isCategory(value)) throw new ForumError("Pick a category.", 400);
  return value;
}

function checkText(value: unknown, max: number, what: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new ForumError(`Write ${what} first.`, 400);
  if (text.length > max) throw new ForumError(`Keep ${what} under ${max} characters.`, 400);
  return text;
}

function checkFlag(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new ForumError(`${name} must be true or false.`, 400);
  return value;
}

export function checkThread(body: unknown): { title: string; category: string; body: string } {
  const input = fields(body);
  return {
    title: checkTitle(input.title),
    category: input.category === undefined ? "general" : checkCategory(input.category),
    body: checkText(input.body, THREAD_BODY_MAX, "a message"),
  };
}

export function checkReply(body: unknown): string {
  return checkText(fields(body).body, REPLY_BODY_MAX, "a reply");
}

type ThreadRow = Omit<ForumThread, "reply_count"> & { reply_count: string | number };

function toThread(row: ThreadRow): ForumThread {
  return { ...row, reply_count: Number(row.reply_count) };
}

export async function listThreads(db: SqlFn, category?: string): Promise<ForumThread[]> {
  const rows = (await db`
    select t.id, t.user_id, t.category, t.title, t.body, t.pinned, t.hidden, t.created_at, t.updated_at,
      coalesce(nullif(u.display_name, ''), nullif(u.username, ''), 'Member') as author,
      (select count(*) from forum_replies r where r.thread_id = t.id and not r.hidden) as reply_count
    from forum_threads t join users u on u.id = t.user_id
    where not t.hidden and (${category ?? null} is null or t.category = ${category ?? null})
    order by t.pinned desc, coalesce(t.updated_at, t.created_at) desc
    limit ${PAGE_SIZE}
  `) as ThreadRow[];
  return rows.map(toThread);
}

export async function getThread(db: SqlFn, id: string, includeHidden = false): Promise<ForumThread | null> {
  if (!UUID_RE.test(id)) return null;
  const rows = (await db`
    select t.id, t.user_id, t.category, t.title, t.body, t.pinned, t.hidden, t.created_at, t.updated_at,
      coalesce(nullif(u.display_name, ''), nullif(u.username, ''), 'Member') as author,
      (select count(*) from forum_replies r where r.thread_id = t.id and not r.hidden) as reply_count
    from forum_threads t join users u on u.id = t.user_id
    where t.id = ${id} and (not t.hidden or ${includeHidden})
    limit 1
  `) as ThreadRow[];
  return rows[0] ? toThread(rows[0]) : null;
}

export async function listReplies(db: SqlFn, threadId: string, includeHidden = false): Promise<ForumReply[]> {
  return (await db`
    select r.id, r.thread_id, r.user_id, r.body, r.hidden, r.created_at, r.updated_at,
      coalesce(nullif(u.display_name, ''), nullif(u.username, ''), 'Member') as author
    from forum_replies r join users u on u.id = r.user_id
    where r.thread_id = ${threadId} and (not r.hidden or ${includeHidden})
    order by r.created_at asc, r.id asc
  `) as ForumReply[];
}

export async function createThread(db: SqlFn, caller: Caller, body: unknown): Promise<{ id: string }> {
  const input = checkThread(body);
  const rows = (await db`
    insert into forum_threads (user_id, category, title, body)
    values (${caller.userId}, ${input.category}, ${input.title}, ${input.body})
    returning id
  `) as { id: string }[];
  return rows[0];
}

export async function updateThread(db: SqlFn, caller: Caller, id: string, body: unknown): Promise<void> {
  if (!UUID_RE.test(id)) throw new ForumError("That thread does not exist.", 404);
  const rows = (await db`select user_id from forum_threads where id = ${id} limit 1`) as { user_id: string }[];
  if (!rows[0]) throw new ForumError("That thread does not exist.", 404);
  const input = fields(body);
  const owner = canModerate(caller);
  const isAuthor = rows[0].user_id === caller.userId;
  const hasContent = input.title !== undefined || input.body !== undefined || input.category !== undefined;
  const hasFlags = input.pinned !== undefined || input.hidden !== undefined;
  if (hasFlags && !owner) throw new ForumError("Only NEON owners can pin or hide threads.", 403);
  if (hasContent && !isAuthor) throw new ForumError("You can only edit your own threads.", 403);
  if (!hasContent && !hasFlags) throw new ForumError("Nothing to update.", 400);
  const title = input.title !== undefined ? checkTitle(input.title) : null;
  const category = input.category !== undefined ? checkCategory(input.category) : null;
  const text = input.body !== undefined ? checkText(input.body, THREAD_BODY_MAX, "a message") : null;
  const pinned = input.pinned !== undefined ? checkFlag(input.pinned, "pinned") : null;
  const hidden = input.hidden !== undefined ? checkFlag(input.hidden, "hidden") : null;
  await db`
    update forum_threads set
      title = coalesce(${title}, title),
      category = coalesce(${category}, category),
      body = coalesce(${text}, body),
      pinned = coalesce(${pinned}, pinned),
      hidden = coalesce(${hidden}, hidden),
      updated_at = case when ${hasContent} then strftime('%Y-%m-%dT%H:%M:%fZ','now') else updated_at end
    where id = ${id}
  `;
}

export async function deleteThread(db: SqlFn, caller: Caller, id: string): Promise<void> {
  if (!UUID_RE.test(id)) throw new ForumError("That thread does not exist.", 404);
  const rows = (await db`select user_id from forum_threads where id = ${id} limit 1`) as { user_id: string }[];
  if (!rows[0]) throw new ForumError("That thread does not exist.", 404);
  if (rows[0].user_id !== caller.userId && !canModerate(caller)) throw new ForumError("You can only delete your own threads.", 403);
  await db`delete from forum_threads where id = ${id}`;
}

export async function createReply(db: SqlFn, caller: Caller, threadId: string, body: unknown): Promise<{ id: string }> {
  if (!UUID_RE.test(threadId)) throw new ForumError("That thread does not exist.", 404);
  const text = checkReply(body);
  const threads = (await db`select 1 as ok from forum_threads where id = ${threadId} and not hidden limit 1`) as { ok: number }[];
  if (!threads[0]) throw new ForumError("That thread does not exist.", 404);
  const rows = (await db`
    insert into forum_replies (thread_id, user_id, body)
    values (${threadId}, ${caller.userId}, ${text})
    returning id
  `) as { id: string }[];
  await db`update forum_threads set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${threadId}`;
  return rows[0];
}

export async function updateReply(db: SqlFn, caller: Caller, id: string, body: unknown): Promise<void> {
  if (!UUID_RE.test(id)) throw new ForumError("That reply does not exist.", 404);
  const rows = (await db`select user_id from forum_replies where id = ${id} limit 1`) as { user_id: string }[];
  if (!rows[0]) throw new ForumError("That reply does not exist.", 404);
  const input = fields(body);
  const owner = canModerate(caller);
  const isAuthor = rows[0].user_id === caller.userId;
  if (input.hidden !== undefined && !owner) throw new ForumError("Only NEON owners can hide replies.", 403);
  if (input.body !== undefined && !isAuthor) throw new ForumError("You can only edit your own replies.", 403);
  if (input.body === undefined && input.hidden === undefined) throw new ForumError("Nothing to update.", 400);
  const text = input.body !== undefined ? checkText(input.body, REPLY_BODY_MAX, "a reply") : null;
  const hidden = input.hidden !== undefined ? checkFlag(input.hidden, "hidden") : null;
  await db`
    update forum_replies set
      body = coalesce(${text}, body),
      hidden = coalesce(${hidden}, hidden),
      updated_at = case when ${text !== null} then strftime('%Y-%m-%dT%H:%M:%fZ','now') else updated_at end
    where id = ${id}
  `;
}

export async function deleteReply(db: SqlFn, caller: Caller, id: string): Promise<void> {
  if (!UUID_RE.test(id)) throw new ForumError("That reply does not exist.", 404);
  const rows = (await db`select user_id from forum_replies where id = ${id} limit 1`) as { user_id: string }[];
  if (!rows[0]) throw new ForumError("That reply does not exist.", 404);
  if (rows[0].user_id !== caller.userId && !canModerate(caller)) throw new ForumError("You can only delete your own replies.", 403);
  await db`delete from forum_replies where id = ${id}`;
}
