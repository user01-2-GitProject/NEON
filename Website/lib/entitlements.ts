// Which plan a user has, worked out from everything they've bought: Stripe on
// the website and Google Play in the app. The answer is kept on the users row
// (is_subscriber = Glow, is_lights = Light) so the caps, voices and Live chat
// read one place. plus_source says who set it; a plan granted by hand has no
// source and is never taken away here.
type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** Only an explicitly configured Stripe test key selects sandbox access. If
 * Stripe is off or its key is unavailable, still honor existing live purchases
 * but never turn a stored test purchase into a production entitlement. */
export function stripeEntitlementLivemode(env: Record<string, string | undefined> = process.env): boolean {
  return !/^[sr]k_test_/.test(env.STRIPE_SECRET_KEY?.trim() ?? "");
}

/** Sets the user's plan from their active subscriptions in the configured mode.
 *  Admin-granted plans (plus_source = 'admin') are never overwritten. */
export async function refreshUserPlan(db: SqlFn, userId: string, livemode = stripeEntitlementLivemode()): Promise<boolean> {
  const src = (await db`select plus_source from users where id = ${userId} limit 1`) as { plus_source: string | null }[];
  if (src[0]?.plus_source === "admin") return true;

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
      and livemode = ${livemode}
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

/** Hourly: reconcile bought-plan flags even when no notification arrived.
 * In particular a stale sandbox Glow must not mask a live Light, and a
 * sandbox-only row cannot extend a lapsed live purchase. Manual grants (no
 * plus_source) are untouched. Prefer Play on a tie, as refreshUserPlan does. */
export async function sweepLapsedPlans(db: SqlFn, livemode = stripeEntitlementLivemode()): Promise<number> {
  const rows = (await db`
    with active_paid as (
      select user_id, 3 as priority from play_subscriptions
      where state in ('SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED')
        and expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')
      union all
      select user_id, case when plan = 'glow' then 2 else 1 end as priority from stripe_subscriptions
      where livemode = ${livemode}
        and status in ('active', 'trialing', 'past_due')
        and period_end > strftime('%Y-%m-%dT%H:%M:%fZ','now','-3 days')
    ), best as (
      select user_id, max(priority) as priority from active_paid group by user_id
    ), desired as (
      select u.id, coalesce(b.priority, 0) >= 2 as glow,
        coalesce(b.priority, 0) = 1 as light,
        case when b.priority = 3 then 'play' when b.priority in (1, 2) then 'stripe' else null end as source
      from users u left join best b on b.user_id = u.id
      where u.plus_source is not null and u.plus_source != 'admin'
    )
    update users set is_subscriber = desired.glow, is_lights = desired.light, plus_source = desired.source
    from desired
    where users.id = desired.id and users.plus_source is not null
      and (users.is_subscriber is not desired.glow or users.is_lights is not desired.light or users.plus_source is not desired.source)
    returning id
  `) as unknown[];
  return rows.length;
}
