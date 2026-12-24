// Community message board: threads and replies stored in D1.
// Anyone may read; any signed-in user may post. Authors edit and delete their
// own posts; owners and staff can pin, hide and remove any post.
import type { Caller } from "@/lib/current-user";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const THREAD_TITLE_MAX = 120;
export const THREAD_BODY_MAX = 10000;
export const REPLY_BODY_MAX = 5000;
export const PAGE_SIZE = 50;
export const SEARCH_MAX = 100;
export const POST_COOLDOWN_SECONDS = 10;
export const POSTS_PER_DAY = 20;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Strong abuse that is not allowed on the board. A small first filter; owners still moderate.
const BLOCKED = /\b(fuck\w*|cunts?|n[i1]gg\w*|faggot\w*|retard\w*|kys|kill yourself|porn\w*|nudes?|naked)\b/i;

export const CATEGORIES = [
  { slug: "general", label: "General" },
  { slug: "shows", label: "Shows & episodes" },
  { slug: "ideas", label: "Ideas" },
  { slug: "help", label: "Help" },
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

/** Approved owners and staff may moderate the board. */
export function canModerate(caller: Pick<Caller, "role" | "ownerApproved">): boolean {
  return (caller.role === "owner" && caller.ownerApproved === true) || caller.role === "staff";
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
  edited_at: string | null;
  last_activity_at: string | null;
  author: string;
  reply_count: number;
  reported: boolean;
  /** Only set for the "Your posts" view: a reply by someone else arrived since the reader last opened it. */
  new_replies?: boolean;
};

export type ForumReply = {
  id: string;
  thread_id: string;
  user_id: string;
  body: string;
  hidden: boolean;
  created_at: string;
  updated_at: string | null;
  edited_at: string | null;
  author: string;
  reported: boolean;
};

function fields(body: unknown): Record<string, unknown> {
  return body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

function rejectBlocked(text: string): void {
  if (BLOCKED.test(text)) throw new ForumError("That language isn't allowed on the board. Please reword it.", 400);
}

function checkTitle(value: unknown): string {
  const title = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!title) throw new ForumError("Add a title.", 400);
  if (title.length > THREAD_TITLE_MAX) throw new ForumError(`Titles are up to ${THREAD_TITLE_MAX} characters.`, 400);
  rejectBlocked(title);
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
  rejectBlocked(text);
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

type ThreadRow = Omit<ForumThread, "reply_count" | "reported" | "new_replies"> & {
  reply_count: string | number;
  reported: string | number | boolean;
  new_replies?: string | number | boolean;
};

function toThread(row: ThreadRow): ForumThread {
  const { reply_count, reported, new_replies, ...rest } = row;
  return {
    ...rest,
    reply_count: Number(reply_count),
    reported: Boolean(reported),
    ...(new_replies === undefined ? {} : { new_replies: Boolean(new_replies) }),
  };
}

type ReplyRow = Omit<ForumReply, "reported"> & { reported: string | number | boolean };

export type ListThreadsOptions = {
  includeHidden?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
  /** Only threads started by this user or with a reply by this user. */
  mineUserId?: string;
};

export async function listThreads(db: SqlFn, category?: string, opts: ListThreadsOptions = {}): Promise<ForumThread[]> {
  const mine = opts.mineUserId ?? null;
  const search = opts.search?.trim().slice(0, SEARCH_MAX) || null;
  const limit = Math.min(Math.max(opts.limit ?? PAGE_SIZE, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const rows = (await db`
    select t.id, t.user_id, t.category, t.title, t.body, t.pinned, t.hidden, t.created_at, t.updated_at,
      t.edited_at, t.last_activity_at,
      coalesce(nullif(u.display_name, ''), nullif(u.username, ''), 'Member') as author,
      (select count(*) from forum_replies r where r.thread_id = t.id and not r.hidden) as reply_count,
      exists (select 1 from forum_reports rp where rp.target_type = 'thread' and rp.target_id = t.id) as reported,
      exists (
        select 1 from forum_replies r where r.thread_id = t.id and not r.hidden
          and r.user_id != ${mine ?? ""} and r.created_at > coalesce(v.seen_at, '')
      ) as new_replies
    from forum_threads t join users u on u.id = t.user_id
    left join forum_thread_visits v on v.thread_id = t.id and v.user_id = ${mine ?? ""}
    where (not t.hidden or ${opts.includeHidden === true})
      and (${category ?? null} is null or t.category = ${category ?? null})
      and (${mine} is null or t.user_id = ${mine} or exists (
        select 1 from forum_replies mr where mr.thread_id = t.id and mr.user_id = ${mine}
      ))
      and (${search} is null or instr(lower(t.title || ' ' || t.body), lower(${search})) > 0)
    order by t.pinned desc, coalesce(t.last_activity_at, t.updated_at, t.created_at) desc, t.id desc
    limit ${limit} offset ${offset}
  `) as ThreadRow[];
  return rows.map((row) => ({
    ...toThread(row),
    ...(mine ? {} : { new_replies: undefined }),
  }));
}

export async function getThread(db: SqlFn, id: string, includeHidden = false): Promise<ForumThread | null> {
  if (!UUID_RE.test(id)) return null;
  const rows = (await db`
    select t.id, t.user_id, t.category, t.title, t.body, t.pinned, t.hidden, t.created_at, t.updated_at,
      t.edited_at, t.last_activity_at,
      coalesce(nullif(u.display_name, ''), nullif(u.username, ''), 'Member') as author,
      (select count(*) from forum_replies r where r.thread_id = t.id and not r.hidden) as reply_count,
      exists (select 1 from forum_reports rp where rp.target_type = 'thread' and rp.target_id = t.id) as reported
    from forum_threads t join users u on u.id = t.user_id
    where t.id = ${id} and (not t.hidden or ${includeHidden})
    limit 1
  `) as ThreadRow[];
  return rows[0] ? toThread(rows[0]) : null;
}

export async function listReplies(db: SqlFn, threadId: string, includeHidden = false): Promise<ForumReply[]> {
  const rows = (await db`
    select r.id, r.thread_id, r.user_id, r.body, r.hidden, r.created_at, r.updated_at, r.edited_at,
      coalesce(nullif(u.display_name, ''), nullif(u.username, ''), 'Member') as author,
      exists (select 1 from forum_reports rp where rp.target_type = 'reply' and rp.target_id = r.id) as reported
    from forum_replies r join users u on u.id = r.user_id
    where r.thread_id = ${threadId} and (not r.hidden or ${includeHidden})
    order by r.created_at asc, r.id asc
  `) as ReplyRow[];
  return rows.map((row) => ({ ...row, reported: Boolean(row.reported) }));
}

async function checkPostingRate(db: SqlFn, caller: Caller): Promise<void> {
  if (canModerate(caller)) return;
  const rows = (await db`
    select
      (select count(*) from forum_threads where user_id = ${caller.userId}
        and created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-' || ${POST_COOLDOWN_SECONDS} || ' seconds'))
      + (select count(*) from forum_replies where user_id = ${caller.userId}
        and created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-' || ${POST_COOLDOWN_SECONDS} || ' seconds')) as recent,
      (select count(*) from forum_threads where user_id = ${caller.userId}
        and created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day'))
      + (select count(*) from forum_replies where user_id = ${caller.userId}
        and created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')) as today
  `) as { recent: number; today: number }[];
  if (Number(rows[0]?.recent ?? 0) > 0) {
    throw new ForumError(`Wait ${POST_COOLDOWN_SECONDS} seconds before posting again.`, 429);
  }
  if (Number(rows[0]?.today ?? 0) >= POSTS_PER_DAY) {
    throw new ForumError(`You've reached today's limit of ${POSTS_PER_DAY} posts. Try again tomorrow.`, 429);
  }
}

async function logModeration(
  db: SqlFn,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  prior?: unknown,
): Promise<void> {
  await db`insert into moderation_actions (actor_user_id, action, target_type, target_id, reason, prior)
    values (${actorId}, ${action}, ${targetType}, ${targetId}, 'forum', ${prior === undefined ? null : JSON.stringify(prior)})`;
}

export async function createThread(db: SqlFn, caller: Caller, body: unknown): Promise<{ id: string }> {
  const input = checkThread(body);
  await checkPostingRate(db, caller);
  const rows = (await db`
    insert into forum_threads (user_id, category, title, body)
    values (${caller.userId}, ${input.category}, ${input.title}, ${input.body})
    returning id
  `) as { id: string }[];
  return rows[0];
}

export async function updateThread(db: SqlFn, caller: Caller, id: string, body: unknown): Promise<void> {
  if (!UUID_RE.test(id)) throw new ForumError("That thread does not exist.", 404);
  const rows = (await db`select user_id, pinned, hidden from forum_threads where id = ${id} limit 1`) as {
    user_id: string;
    pinned: boolean;
    hidden: boolean;
  }[];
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
      edited_at = case when ${hasContent} then strftime('%Y-%m-%dT%H:%M:%fZ','now') else edited_at end,
      updated_at = case when ${hasContent} then strftime('%Y-%m-%dT%H:%M:%fZ','now') else updated_at end
    where id = ${id}
  `;
  if (owner && pinned !== null) {
    await logModeration(db, caller.userId, pinned ? "forum_pin" : "forum_unpin", "forum_thread", id, { pinned: Boolean(rows[0].pinned) });
  }
  if (owner && hidden !== null) {
    await logModeration(db, caller.userId, hidden ? "forum_hide" : "forum_unhide", "forum_thread", id, { hidden: Boolean(rows[0].hidden) });
  }
}

export async function deleteThread(db: SqlFn, caller: Caller, id: string): Promise<void> {
  if (!UUID_RE.test(id)) throw new ForumError("That thread does not exist.", 404);
  const rows = (await db`select user_id from forum_threads where id = ${id} limit 1`) as { user_id: string }[];
  if (!rows[0]) throw new ForumError("That thread does not exist.", 404);
  const isAuthor = rows[0].user_id === caller.userId;
  if (!isAuthor && !canModerate(caller)) throw new ForumError("You can only delete your own threads.", 403);
  if (canModerate(caller) && !isAuthor) {
    await logModeration(db, caller.userId, "forum_delete_thread", "forum_thread", id);
  }
  await db`delete from forum_reports where (target_type = 'thread' and target_id = ${id})
    or (target_type = 'reply' and target_id in (select id from forum_replies where thread_id = ${id}))`;
  await db`delete from forum_thread_visits where thread_id = ${id}`;
  await db`delete from forum_threads where id = ${id}`;
}

export async function createReply(db: SqlFn, caller: Caller, threadId: string, body: unknown): Promise<{ id: string }> {
  if (!UUID_RE.test(threadId)) throw new ForumError("That thread does not exist.", 404);
  const text = checkReply(body);
  const threads = (await db`select 1 as ok from forum_threads where id = ${threadId} and not hidden limit 1`) as { ok: number }[];
  if (!threads[0]) throw new ForumError("That thread does not exist.", 404);
  await checkPostingRate(db, caller);
  const rows = (await db`
    insert into forum_replies (thread_id, user_id, body)
    values (${threadId}, ${caller.userId}, ${text})
    returning id
  `) as { id: string }[];
  await db`update forum_threads set last_activity_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${threadId}`;
  return rows[0];
}

export async function updateReply(db: SqlFn, caller: Caller, id: string, body: unknown): Promise<void> {
  if (!UUID_RE.test(id)) throw new ForumError("That reply does not exist.", 404);
  const rows = (await db`select user_id, hidden from forum_replies where id = ${id} limit 1`) as {
    user_id: string;
    hidden: boolean;
  }[];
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
      edited_at = case when ${text !== null} then strftime('%Y-%m-%dT%H:%M:%fZ','now') else edited_at end,
      updated_at = case when ${text !== null} then strftime('%Y-%m-%dT%H:%M:%fZ','now') else updated_at end
    where id = ${id}
  `;
  if (owner && hidden !== null) {
    await logModeration(db, caller.userId, hidden ? "forum_hide_reply" : "forum_unhide_reply", "forum_reply", id, {
      hidden: Boolean(rows[0].hidden),
    });
  }
}

export async function deleteReply(db: SqlFn, caller: Caller, id: string): Promise<void> {
  if (!UUID_RE.test(id)) throw new ForumError("That reply does not exist.", 404);
  const rows = (await db`select user_id from forum_replies where id = ${id} limit 1`) as { user_id: string }[];
  if (!rows[0]) throw new ForumError("That reply does not exist.", 404);
  const isAuthor = rows[0].user_id === caller.userId;
  if (!isAuthor && !canModerate(caller)) throw new ForumError("You can only delete your own replies.", 403);
  if (canModerate(caller) && !isAuthor) {
    await logModeration(db, caller.userId, "forum_delete_reply", "forum_reply", id);
  }
  await db`delete from forum_reports where target_type = 'reply' and target_id = ${id}`;
  await db`delete from forum_replies where id = ${id}`;
}

// A signed-in reader reports a thread or reply for an owner to check.
export async function reportPost(db: SqlFn, caller: Caller, body: unknown): Promise<{ ok: true }> {
  const input = fields(body);
  const targetType = input.target_type === "reply" ? "reply" : input.target_type === "thread" ? "thread" : null;
  const targetId = typeof input.target_id === "string" ? input.target_id : "";
  if (!targetType || !UUID_RE.test(targetId)) throw new ForumError("That post does not exist.", 404);
  const rows = (targetType === "thread"
    ? await db`select user_id from forum_threads where id = ${targetId} and not hidden limit 1`
    : await db`select user_id from forum_replies where id = ${targetId} and not hidden limit 1`) as { user_id: string }[];
  if (!rows[0]) throw new ForumError("That post does not exist.", 404);
  if (rows[0].user_id === caller.userId) throw new ForumError("You can't report your own post.", 400);
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 300) || null : null;
  await db`insert into forum_reports (reporter_id, target_type, target_id, reason)
    values (${caller.userId}, ${targetType}, ${targetId}, ${reason})
    on conflict (reporter_id, target_type, target_id) do nothing`;
  return { ok: true };
}

// Records that a signed-in reader opened this thread, which clears its "New" mark.
export async function markThreadSeen(db: SqlFn, userId: string, threadId: string): Promise<void> {
  if (!UUID_RE.test(threadId)) return;
  await db`insert into forum_thread_visits (user_id, thread_id, seen_at)
    values (${userId}, ${threadId}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (user_id, thread_id) do update set seen_at = excluded.seen_at`;
}
