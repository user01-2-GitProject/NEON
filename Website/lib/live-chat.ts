// NEON Live chat. Everyone (signed out too) reads; subscribers and owners post.
// Messages live 3 days. See docs/live-chat-plan.md.
import type { Caller } from "@/lib/current-user";
import { LiveError, isLiveOwner } from "@/lib/live";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const CHAT_BODY_MAX = 280;
export const CHAT_NAME_MAX = 30;
export const CHAT_COOLDOWN_SECONDS = 3;
export const CHAT_KEEP_DAYS = 3;
export const CHAT_PAGE = 50;

export type ChatMessage = {
  id: number;
  name: string;
  body: string;
  at: string;
  on_air: boolean;
  // Owners only: the writer's standing, so the moderation menu shows the right choices.
  writer?: { subscriber: boolean; muted: boolean; owner: boolean };
};

export const MOD_ACTIONS = ["hide", "mute_hour", "mute", "unmute", "subscriber_on", "subscriber_off"] as const;
export type ModAction = (typeof MOD_ACTIONS)[number];

export type ChatAccess = "read" | "subscribe" | "post";

/** What this visitor may do in the chat: read only, read + "subscribe to chat", or post. */
export function chatAccess(caller: Pick<Caller, "role" | "ownerApproved"> | null, isSubscriber: boolean): ChatAccess {
  if (!caller) return "read";
  if ((caller.role === "owner" && caller.ownerApproved) || isSubscriber) return "post";
  return "subscribe";
}

const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|gg|ly|xyz|app|dev)\b)/i;

/** Cleans a message and name; throws a LiveError a person can read. */
export function checkChat(input: unknown): { name: string; body: string } {
  const rec = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const body = typeof rec.body === "string" ? rec.body.replace(/\s+/g, " ").trim() : "";
  const name = typeof rec.name === "string" ? rec.name.replace(/\s+/g, " ").trim() : "";
  if (!body) throw new LiveError("Type a message first.", 400);
  if (body.length > CHAT_BODY_MAX) throw new LiveError(`Keep it under ${CHAT_BODY_MAX} characters.`, 400);
  if (!name) throw new LiveError("Pick a name to chat with.", 400);
  if (name.length > CHAT_NAME_MAX) throw new LiveError(`Names are up to ${CHAT_NAME_MAX} characters.`, 400);
  if (LINK.test(body) || LINK.test(name)) throw new LiveError("Links aren't allowed in chat.", 400);
  return { name, body };
}

export async function isSubscriber(db: SqlFn, userId: string): Promise<boolean> {
  const rows = (await db`select is_subscriber from users where id = ${userId} limit 1`) as { is_subscriber: boolean }[];
  return rows[0]?.is_subscriber === true;
}

/** Newest visible messages, oldest first. Owners also get each writer's standing. */
export async function listChat(db: SqlFn, sessionId: string, opts: { owner?: boolean } = {}): Promise<ChatMessage[]> {
  // The public polls this every few seconds: skip the writer lookup unless an owner asks.
  const rows = (opts.owner ? await db`
    select c.id, c.display_name, c.body, c.created_at, c.aired_turn_id,
      u.is_subscriber, (u.role = 'owner' and u.owner_approved) as is_owner,
      exists (select 1 from live_chat_mutes m where m.user_id = c.user_id and (m.muted_until is null or m.muted_until > strftime('%Y-%m-%dT%H:%M:%fZ','now'))) as muted
    from live_chat_messages c join users u on u.id = c.user_id
    where c.session_id = ${sessionId} and not c.hidden
      and c.created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now', '-' || ${CHAT_KEEP_DAYS} || ' days')
    order by c.id desc limit ${CHAT_PAGE}
  ` : await db`
    select c.id, c.display_name, c.body, c.created_at, c.aired_turn_id
    from live_chat_messages c
    where c.session_id = ${sessionId} and not c.hidden
      and c.created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now', '-' || ${CHAT_KEEP_DAYS} || ' days')
    order by c.id desc limit ${CHAT_PAGE}
  `) as {
    id: string | number; display_name: string; body: string; created_at: string | Date; aired_turn_id: string | null;
    is_subscriber: boolean; is_owner: boolean; muted: boolean;
  }[];
  return rows.reverse().map((r) => ({
    id: Number(r.id),
    name: r.display_name,
    body: r.body,
    at: new Date(r.created_at).toISOString(),
    on_air: Boolean(r.aired_turn_id),
    ...(opts.owner ? { writer: { subscriber: Boolean(r.is_subscriber), muted: Boolean(r.muted), owner: Boolean(r.is_owner) } } : {}),
  }));
}

/**
 * Owner moderation on a chat message: hide it, or act on its writer (mute for
 * an hour or for good, unmute, switch the subscriber flag). Owners can't be muted.
 */
export async function moderateChat(db: SqlFn, caller: Caller, input: unknown): Promise<{ ok: true }> {
  if (!isLiveOwner(caller)) throw new LiveError("You don't have permission to do that.", 403);
  const rec = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const id = Number(rec.message_id);
  const action = rec.action as ModAction;
  if (!Number.isSafeInteger(id) || id < 1) throw new LiveError("message_id is required", 400);
  if (!(MOD_ACTIONS as readonly string[]).includes(String(action))) throw new LiveError("unknown action", 400);
  const rows = (await db`
    select c.user_id, (u.role = 'owner' and u.owner_approved) as is_owner
    from live_chat_messages c join users u on u.id = c.user_id where c.id = ${id} limit 1
  `) as { user_id: string; is_owner: boolean }[];
  const target = rows[0];
  if (!target) throw new LiveError("That message is gone.", 404);
  if ((action === "mute" || action === "mute_hour") && target.is_owner) throw new LiveError("Owners can't be muted.", 400);
  switch (action) {
    case "hide":
      await db`update live_chat_messages set hidden = true where id = ${id}`;
      break;
    case "mute_hour":
      await db`insert into live_chat_mutes (user_id, muted_until, reason) values (${target.user_id}, strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 hour'), 'muted 1 hour')
        on conflict (user_id) do update set muted_until = excluded.muted_until, reason = excluded.reason`;
      break;
    case "mute":
      await db`insert into live_chat_mutes (user_id, muted_until, reason) values (${target.user_id}, null, 'muted')
        on conflict (user_id) do update set muted_until = null, reason = excluded.reason`;
      break;
    case "unmute":
      await db`delete from live_chat_mutes where user_id = ${target.user_id}`;
      break;
    case "subscriber_on":
    case "subscriber_off":
      await db`update users set is_subscriber = ${action === "subscriber_on"} where id = ${target.user_id}`;
      break;
  }
  return { ok: true };
}

/** Posts as the caller. Checks access, mutes and the 3-second cooldown. */
export async function postChat(db: SqlFn, caller: Caller, sessionId: string, input: unknown): Promise<ChatMessage> {
  const { name, body } = checkChat(input);
  const rows = (await db`
    select u.is_subscriber,
      exists (select 1 from live_chat_mutes m where m.user_id = u.id and (m.muted_until is null or m.muted_until > strftime('%Y-%m-%dT%H:%M:%fZ','now'))) as muted,
      exists (select 1 from live_chat_messages c where c.user_id = u.id
              and c.created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now', '-' || ${CHAT_COOLDOWN_SECONDS} || ' seconds')) as cooling_down
    from users u where u.id = ${caller.userId} limit 1
  `) as { is_subscriber: boolean; muted: boolean; cooling_down: boolean }[];
  const me = rows[0];
  if (!me) throw new LiveError("Sign in to chat.", 401);
  if (chatAccess(caller, me.is_subscriber) !== "post") throw new LiveError("Chat is for subscribers.", 403);
  if (me.muted) throw new LiveError("You're muted in chat for now.", 403);
  if (me.cooling_down) throw new LiveError(`Wait ${CHAT_COOLDOWN_SECONDS} seconds between messages.`, 429);
  // Insert only if nothing was posted in the cooldown window, in one statement,
  // so two requests at once can't both slip past the check above.
  const inserted = (await db`
    insert into live_chat_messages (session_id, user_id, display_name, body)
    select ${sessionId}, ${caller.userId}, ${name}, ${body}
    where not exists (
      select 1 from live_chat_messages c where c.user_id = ${caller.userId}
        and c.created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now', '-' || ${CHAT_COOLDOWN_SECONDS} || ' seconds')
    )
    returning id, created_at
  `) as { id: string | number; created_at: string | Date }[];
  if (!inserted[0]) throw new LiveError(`Wait ${CHAT_COOLDOWN_SECONDS} seconds between messages.`, 429);
  return { id: Number(inserted[0].id), name, body, at: new Date(inserted[0].created_at).toISOString(), on_air: false };
}

/** Deletes messages older than 3 days. Cheap; safe to call often. */
export async function pruneChat(db: SqlFn): Promise<void> {
  await db`delete from live_chat_messages where created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now', '-' || ${CHAT_KEEP_DAYS} || ' days')`;
}
