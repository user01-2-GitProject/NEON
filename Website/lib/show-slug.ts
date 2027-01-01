// Public podcast addresses: /<slug>/feed.xml. A show uses its stored slug when
// it has one; otherwise the slug is made from the title, so a show created
// before slugs were saved still has a stable public feed address.

export function slugFromTitle(title: string): string {
  return title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export function showFeedSlug(show: { slug?: string | null; title: string }): string | null {
  const stored = show.slug?.trim().toLowerCase() ?? "";
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(stored)) return stored;
  const derived = slugFromTitle(show.title);
  return derived || null;
}

export function publicFeedPath(show: { slug?: string | null; title: string; rss_token: string; is_active?: boolean | number }): string {
  const slug = show.is_active === false || show.is_active === 0 ? null : showFeedSlug(show);
  return slug ? `/${slug}/feed.xml` : `/feed/${show.rss_token}`;
}

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** The active show whose public feed lives at /<slug>/feed.xml, or null. */
export async function showForFeedSlug(db: SqlFn, slug: string): Promise<{ id: string; rss_token: string; slug: string } | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  const rows = (await db`
    select id, title, slug, rss_token from shows where is_active
  `) as { id: string; title: string; slug: string | null; rss_token: string }[];
  const matches = rows.filter((row) => showFeedSlug(row) === slug);
  return matches.length === 1 ? { id: matches[0].id, rss_token: matches[0].rss_token, slug } : null;
}
