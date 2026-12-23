// Which plan a user has, worked out from everything they've bought: Stripe on
// the website and Google Play in the app. The answer is kept on the users row
// (is_subscriber = Glow, is_lights = Light) so the caps, voices and Live chat
// read one place. plus_source says who set it; a plan granted by hand has no
// source and is never taken away here.
type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** Sets the user's plan from their live subscriptions. Returns whether they have a paid one. */
export async function refreshUserPlan(db: SqlFn, userId: string): Promise<boolean> {
  // past_due keeps access while Stripe retries the card. The 3 days after
  // period_end cover a renewal webhook that arrives late.
  const live = (await db`
    select 'glow' as plan, 'play' as source from play_subscriptions
    where user_id = ${userId}
      and state in ('SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED')
      and expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')
    union all
    select plan, 'stripe' as source from stripe_subscriptions
    where user_id = ${userId}
      and status in ('active', 'trialing', 'past_due')
      and period_end > strftime('%Y-%m-%dT%H:%M:%fZ','now','-3 days')
  `) as { plan: string; source: string }[];
  const best = live.find((row) => row.plan === "glow") ?? live[0];
  if (best) {
    const glow = best.plan === "glow";
    await db`
      update users set is_subscriber = ${glow ? 1 : 0}, is_lights = ${glow ? 0 : 1}, plus_source = ${best.source}
      where id = ${userId}
    `;
    return true;
  }
  await db`update users set is_subscriber = 0, is_lights = 0, plus_source = null where id = ${userId} and plus_source is not null`;
  return false;
}

/** Hourly: end plans whose last paid period ran out without a notification reaching us. */
export async function sweepLapsedPlans(db: SqlFn): Promise<number> {
  const rows = (await db`
    update users set is_subscriber = 0, is_lights = 0, plus_source = null
    where plus_source is not null
      and not exists (
        select 1 from play_subscriptions p
        where p.user_id = users.id
          and p.state in ('SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED')
          and p.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')
      )
      and not exists (
        select 1 from stripe_subscriptions s
        where s.user_id = users.id
          and s.status in ('active', 'trialing', 'past_due')
          and s.period_end > strftime('%Y-%m-%dT%H:%M:%fZ','now','-3 days')
      )
    returning id
  `) as unknown[];
  return rows.length;
}
