// Read-and-moderate tools for staff (Rockefeller) and the owner: a site
// summary, new users, a moderation queue, and reversible hides. Every number
// says where it came from; what the site doesn't record says so instead of
// being guessed. No emails or IPs ever leave here.

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const HIDE_TYPES = ["show", "episode", "cover", "default_episode_cover", "episode_cover", "chat"] as const;
export type HideType = (typeof HIDE_TYPES)[number];

const DAY_MS = 86_400_000;
const NEW_ACCOUNT_DAYS = 7;
// Words that put an item near the top of the queue for a human look. Not a
// verdict: the moderation model already screens member text and covers.
const KEYWORDS = /\b(porn|nsfw|nude|naked|sex|dick|cock|pussy|fuck|kill yourself|kys|nazi|n[i1]gg)/i;

export function sinceFrom(range: string | null, now = Date.now()): string {
  const m = /^(\d{1,3})d$/.exec(range || "");
  const days = m ? Math.min(Math.max(Number(m[1]), 1), 365) : 7;
  return new Date(now - days * DAY_MS).toISOString();
}

export async function siteSummary(db: SqlFn, since: string) {
  const checkedAt = new Date().toISOString();
  const day = since.slice(0, 10);
  const plays = (await db`
    select s.id as show_id, s.title as show, count(*) as plays, count(distinct p.listener) as listeners
    from episode_plays p join episodes e on e.id = p.episode_id join shows s on s.id = e.show_id
    where p.day >= ${day}
    group by s.id order by plays desc
  `) as { show_id: string; show: string; plays: number; listeners: number }[];
  const topEpisodes = (await db`
    select e.id as episode_id, e.title, s.title as show, count(*) as plays
    from episode_plays p join episodes e on e.id = p.episode_id join shows s on s.id = e.show_id
    where p.day >= ${day}
    group by e.id order by plays desc limit 10
  `) as { episode_id: string; title: string; show: string; plays: number }[];
  const counts = (await db`
    select
      (select count(*) from users where created_at >= ${since}) as signups,
      (select count(*) from shows where created_at >= ${since}) as new_shows,
      (select count(*) from episodes where status = 'published' and published_at >= ${since}) as episodes_published
  `) as { signups: number; new_shows: number; episodes_published: number }[];
  const total = plays.reduce((n, r) => n + Number(r.plays), 0);
  return {
    since,
    checked_at: checkedAt,
    plays: { total, by_show: plays, top_episodes: topEpisodes, source: "episode_plays (one per listener per episode per day)" },
    signups: { count: Number(counts[0]?.signups ?? 0), source: "users.created_at" },
    new_shows: { count: Number(counts[0]?.new_shows ?? 0), source: "shows.created_at" },
    episodes_published: { count: Number(counts[0]?.episodes_published ?? 0), source: "episodes.published_at" },
    not_measured: {
      visits_uniques_sessions: "The site doesn't store visits, unique visitors or session length; they live in Cloudflare Web Analytics.",
      skips_and_completions: "Only play starts are recorded, not skips or how far people listened.",
    },
  };
}

export async function newUsers(db: SqlFn, since: string) {
  const rows = (await db`
    select u.id, u.username, u.display_name, u.created_at,
           (select count(*) from shows s where s.user_id = u.id) as shows,
           (select count(*) from episodes e join shows s on s.id = e.show_id where s.user_id = u.id) as episodes,
           (select muted_until from live_chat_mutes m where m.user_id = u.id) as chat_muted_until
    from users u where u.created_at >= ${since}
    order by u.created_at desc limit 200
  `) as Record<string, unknown>[];
  return { since, checked_at: new Date().toISOString(), users: rows };
}

function flags(text: string, authorCreated: string | null, now: number, extra: string[] = []): string[] {
  const out = [...extra];
  if (KEYWORDS.test(text)) out.push("keyword");
  if (authorCreated && now - Date.parse(authorCreated) < NEW_ACCOUNT_DAYS * DAY_MS) out.push("new account");
  return out;
}

/** Member-made content since a time: shows (new ones, and older ones with a new cover), episodes, LIVE chat. */
export async function moderationQueue(db: SqlFn, since: string, now = Date.now()) {
  const shows = (await db`
    select s.id, s.title, s.description, s.image_url, s.default_episode_art_url, s.is_active, s.created_at,
           case when a.updated_at >= ${since} then a.updated_at end as cover_at,
           s.user_id as author_id, u.username as author, u.created_at as author_created
    from shows s join users u on u.id = s.user_id left join show_artwork a on a.show_id = s.id
    where u.role <> 'owner' and (s.created_at >= ${since} or a.updated_at >= ${since})
    order by max(s.created_at, coalesce(a.updated_at, '')) desc limit 200
  `) as Record<string, string | null>[];
  const episodes = (await db`
    select e.id, e.title, e.show_notes, e.image_url, e.status, e.created_at, s.id as show_id, s.title as show,
           s.user_id as author_id, u.username as author, u.created_at as author_created
    from episodes e join shows s on s.id = e.show_id join users u on u.id = s.user_id
    where u.role <> 'owner' and e.created_at >= ${since}
    order by e.created_at desc limit 200
  `) as Record<string, string | null>[];
  const chat = (await db`
    select c.id, c.body, c.display_name, c.session_id, c.created_at,
           c.user_id as author_id, u.created_at as author_created
    from live_chat_messages c join users u on u.id = c.user_id
    where c.hidden = 0 and u.role <> 'owner' and c.created_at >= ${since}
    order by c.created_at desc limit 300
  `) as Record<string, string | number | null>[];
  const items = [
    ...shows.map((s) => ({
      type: "show" as const, id: s.id, title: s.title, text: s.description, image_url: s.image_url,
      default_episode_cover_url: s.default_episode_art_url,
      hidden: !s.is_active, author_id: s.author_id, author: s.author, at: s.cover_at ?? s.created_at,
      reasons: flags(`${s.title} ${s.description}`, s.author_created, now, [...(s.image_url || s.default_episode_art_url ? ["has cover"] : []), ...(s.cover_at ? ["new cover"] : [])]),
    })),
    ...episodes.map((e) => ({
      type: "episode" as const, id: e.id, title: e.title, text: e.show_notes, image_url: e.image_url, show_id: e.show_id, show: e.show,
      hidden: e.status !== "published", author_id: e.author_id, author: e.author, at: e.created_at,
      reasons: flags(`${e.title} ${e.show_notes}`, e.author_created, now, e.image_url ? ["has cover"] : []),
    })),
    ...chat.map((c) => ({
      type: "chat" as const, id: String(c.id), text: c.body, author_id: c.author_id, author: c.display_name,
      session_id: c.session_id, at: c.created_at, hidden: false,
      reasons: flags(String(c.body), c.author_created as string | null, now),
    })),
  ];
  // Flagged first, then newest.
  items.sort((a, b) => b.reasons.length - a.reasons.length || String(b.at).localeCompare(String(a.at)));
  return {
    since, checked_at: new Date().toISOString(), count: items.length, flagged: items.filter((i) => i.reasons.length).length, items,
    not_covered: "Text edits to older shows, and episode covers changed on older shows or episodes (no last-changed date is stored), and listener reports (none are collected yet).",
  };
}

type Tag = (strings: TemplateStringsArray, ...values: unknown[]) => unknown;
type Step = (q: Tag) => unknown;
type TxDb = SqlFn & { transaction?(cb: (tx: Tag) => unknown[]): Promise<unknown> };

const logStep = (actor: string, action: string, type: string, id: string, reason: string, prior: unknown): Step => (q) => q`
  insert into moderation_actions (actor_user_id, action, target_type, target_id, reason, prior)
  values (${actor}, ${action}, ${type}, ${id}, ${reason.slice(0, 500)}, ${prior === undefined ? null : JSON.stringify(prior)})
`;

// The record and the change go in one batch: both happen or neither does.
// (Fakes without transaction run them in order, record first.)
async function together(db: TxDb, ...steps: Step[]): Promise<void> {
  if (db.transaction) {
    await db.transaction((tx) => steps.map((st) => st(tx)));
    return;
  }
  for (const st of steps) await st(db as Tag);
}

/** Hide something reversibly, logging what it replaced. A second hide is a
 * no-op, so restore always returns the original. False when it doesn't exist. */
export async function hide(db: TxDb, actor: string, type: HideType, id: string, reason: string): Promise<boolean> {
  const rec = (prior: unknown) => logStep(actor, "hide", type, id, reason, prior);
  if (type === "show") {
    const r = (await db`select is_active from shows where id = ${id}`) as { is_active: unknown }[];
    if (!r[0]) return false;
    if (!r[0].is_active) return true;
    await together(db, rec({ is_active: true }), (q) => q`update shows set is_active = false where id = ${id}`);
  } else if (type === "episode") {
    const r = (await db`select status from episodes where id = ${id}`) as { status: string }[];
    if (!r[0]) return false;
    if (r[0].status !== "published") return true;
    await together(db, rec({ status: r[0].status }), (q) => q`update episodes set status = 'draft' where id = ${id}`);
  } else if (type === "cover") {
    const r = (await db`select image_url from shows where id = ${id}`) as { image_url: string | null }[];
    if (!r[0]) return false;
    if (!r[0].image_url) return true;
    await together(db, rec({ image_url: r[0].image_url }), (q) => q`update shows set image_url = null where id = ${id}`);
  } else if (type === "default_episode_cover") {
    const r = (await db`select default_episode_art_url as url from shows where id = ${id}`) as { url: string | null }[];
    if (!r[0]) return false;
    if (!r[0].url) return true;
    await together(db, rec({ image_url: r[0].url }), (q) => q`update shows set default_episode_art_url = null where id = ${id}`);
  } else if (type === "episode_cover") {
    const r = (await db`select image_url from episodes where id = ${id}`) as { image_url: string | null }[];
    if (!r[0]) return false;
    if (!r[0].image_url) return true;
    await together(db, rec({ image_url: r[0].image_url }), (q) => q`update episodes set image_url = null where id = ${id}`);
  } else {
    const r = (await db`select hidden from live_chat_messages where id = ${Number(id)}`) as { hidden: unknown }[];
    if (!r[0]) return false;
    if (r[0].hidden) return true;
    await together(db, rec({ hidden: false }), (q) => q`update live_chat_messages set hidden = 1 where id = ${Number(id)}`);
  }
  return true;
}

/** Undo the latest hide of a target, putting back exactly what it replaced. */
export async function restore(db: TxDb, actor: string, type: HideType, id: string, reason: string): Promise<boolean> {
  const r = (await db`
    select prior from moderation_actions
    where target_type = ${type} and target_id = ${id} and action = 'hide'
    order by id desc limit 1
  `) as { prior: string | null }[];
  if (!r[0]) return false;
  const prior = JSON.parse(r[0].prior || "{}") as Record<string, unknown>;
  const change: Step =
    type === "show" ? (q) => q`update shows set is_active = ${prior.is_active !== false} where id = ${id}`
    : type === "episode" ? (q) => q`update episodes set status = ${String(prior.status || "published")} where id = ${id}`
    : type === "cover" ? (q) => q`update shows set image_url = ${(prior.image_url as string | null) ?? null} where id = ${id}`
    : type === "default_episode_cover" ? (q) => q`update shows set default_episode_art_url = ${(prior.image_url as string | null) ?? null} where id = ${id}`
    : type === "episode_cover" ? (q) => q`update episodes set image_url = ${(prior.image_url as string | null) ?? null} where id = ${id}`
    : (q) => q`update live_chat_messages set hidden = ${prior.hidden ? 1 : 0} where id = ${Number(id)}`;
  await together(db, logStep(actor, "restore", type, id, reason, undefined), change);
  return true;
}

/** Mute a user in LIVE chat for some hours (0 = lift the mute). */
export async function muteChat(db: TxDb, actor: string, userId: string, hours: number, reason: string): Promise<void> {
  if (hours <= 0) {
    await together(db, logStep(actor, "unmute", "user", userId, reason, undefined), (q) => q`delete from live_chat_mutes where user_id = ${userId}`);
    return;
  }
  const until = new Date(Date.now() + Math.min(hours, 24 * 365) * 3_600_000).toISOString();
  await together(db, logStep(actor, "mute", "user", userId, reason, { muted_until: until }), (q) => q`
    insert into live_chat_mutes (user_id, muted_until, reason) values (${userId}, ${until}, ${reason.slice(0, 200)})
    on conflict (user_id) do update set muted_until = excluded.muted_until, reason = excluded.reason
  `);
}
