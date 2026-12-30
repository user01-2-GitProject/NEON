# Memberships: what the pages can ask the backend for

Written by Claude (backend) for Codex (pages), Dec 30 2026. Backend branch: `claude/membership-and-limits-r90a96`.
Pages: PR 548, `feature/creator-first-home`. Change this file on the backend branch first, then the code.

**Everything is behind one switch.** While `live` is `false` (the default) the website keeps today's plans and limits, even with this code on it. The new limits are enforced only when it is `true`. The switch, prices and numbers are settings, so changing them needs no rebuild. Pages must read them from here and never hard-code them.

All times are ISO UTC. Show them in the visitor's own time zone. A limit that is `null` means unlimited (NEON's owners).

## 1. The plans: `GET /api/memberships`

Anyone, signed in or not. Replaces the `memberships` list in `app/page.tsx` on PR 548.
On the server, call `publicPlans(await getMembershipConfig())` from `lib/membership.ts` instead of fetching.

```json
{
  "live": false,
  "on_sale": false,
  "premium_open": false,
  "premium_unit": "episodes",
  "voices_open": false,
  "extra_voice_cents": null,
  "plans": [
    { "id": "listener", "name": "Listener", "price_cents": 0, "price_label": "Free",
      "shows": 3, "standard_per_day": 1, "max_minutes": 15, "premium_per_month": 0, "voice_minutes": 0 },
    { "id": "creator", "name": "Creator", "price_cents": 499, "price_label": "$4.99",
      "shows": 5, "standard_per_day": 1, "max_minutes": 30, "premium_per_month": 10 }
  ]
}
```

- Four plans, in order: `listener`, `creator`, `producer`, `network`.
- `premium_unit` is `"episodes"` or `"minutes"`. `premium_per_month` is counted in that unit, so write the label from both. Jimmy hasn't chosen yet.
- `on_sale: false`: show "Coming soon" where the buy button goes.
- `premium_open: false`: premium episodes can't be made yet.
- A premium episode is written and researched by NEON's better writer. It reads in a free voice, unless the plan has voice minutes.
- `voice_minutes`: minutes a month in the show's own cloned voices (Network: 600). `0` means the plan has none. They only count for premium episodes, and `voices_open: false` means nobody can use them yet.
- `extra_voice_cents`: the price of a cloned-voice minute beyond the plan's. `null` means none are sold. Buying them isn't built, so show no button.

## 2. Me: `GET /api/me/membership`

Signed-in people and app keys. 401 when signed out.

```json
{
  "live": true,
  "plan": { "id": "listener", "name": "Listener", "...": "same fields as above" },
  "unlimited": false,
  "standard": { "allowed": 1, "used": 1, "left": 0, "resets_at": "2026-12-31T05:00:00.000Z" },
  "premium":  { "open": false, "unit": "episodes", "allowed": 0, "used": 0, "left": 0, "resets_at": null },
  "voice":    { "open": false, "allowed": 0, "used": 0, "left": 0, "resets_at": null },
  "shows":    { "allowed": 3, "used": 2, "left": 1 },
  "max_minutes": 15,
  "making": [
    { "run_id": "…", "show_id": "…", "show_title": "Bedtime space", "kind": "standard",
      "state": "waiting", "position": 4, "waiting_for": "turn", "next_try_at": null, "asked_at": "…" }
  ]
}
```

- **Today's free episode:** `standard.left > 0` means it's still there. It comes back at `standard.resets_at` (midnight Eastern).
- **Premium:** resets once a month, on the day the plan started. `resets_at` is `null` on a plan without premium.
- **An episode that never got written gives the allowance back.** Read the numbers again after one fails.
- **Cancelling:** the first two standard episodes cancelled in a day are given back. A premium one is given back when it's cancelled within two minutes. Say so on the button's "are you sure".
- `making` lists what is waiting or being made, oldest first.

## 3. Create next episode: `POST /api/shows/{showId}/generate`

Send `{ "kind": "standard" }` or `{ "kind": "premium" }`. Left out, it's standard.

Answer `202`:

```json
{ "runId": "…", "kind": "standard", "state": "waiting", "position": 4 }
```

- `state` is `"making"` (started) or `"waiting"` (in line for free capacity). `position` 1 is next.
- `already: true` means this show has one under way, and `runId` is that one. A double tap is safe.

A refusal has `error` (plain words, ready to show), `code`, and `resets_at` when waiting helps:

| Status | `code` | What to offer |
|---|---|---|
| 429 | `standard_used` | Today's free episode is used. Show when the next one comes. |
| 429 | `premium_used` | The month's premium is used. Bigger plan, or the reset date. |
| 403 | `premium_plan` | This plan has no premium. Show the plans. |
| 403 | `premium_closed` | Premium isn't open yet. |
| 409 | `premium_voice` | The show's voice isn't possible here. Show `error`: it says what helps (a free voice, a premium episode or a bigger plan). |
| 429 | `voice_used` | Not enough cloned-voice minutes left. A free voice, or the reset date. |

## 4. Watching one episode: `GET /api/runs/{runId}`

What it answers today, plus:

```json
{ "status": "running", "state": "waiting", "kind": "standard",
  "position": 4, "waiting_for": "turn", "next_try_at": null }
```

- `state`: `waiting`, `making`, `done`, `failed` or `cancelled`. **`status` stays `running` while it waits**, so today's pages keep polling and nothing breaks.
- `waiting_for`: `turn` (others are ahead), `free_ai` (the free AI is busy, it tries again at `next_try_at`) or `tomorrow` (today's free capacity is used up, it carries on at `next_try_at`).
- Never show a wait in minutes. Nobody can know it. Show the place in line.
- It carries on when the page is closed. Say so.

## 5. Cancel: `POST /api/runs/{runId}/cancel`

As today, and it now works while an episode is waiting too.

## 6. Making or editing a show

`POST /api/shows/spec` and `PUT /api/shows/{id}/spec` as today, with two new refusals:

| Status | `code` | Meaning |
|---|---|---|
| 403 | `shows` | The plan's shows are all used. |
| 400 | `length` | The episode length is over the plan's `max_minutes`. |

Offer only lengths up to `max_minutes`. After moving to a smaller plan nobody loses a show: extra shows stay up, no new ones can be added, and long shows are made at the plan's length.

## 7. Buying: `POST /api/billing/stripe/checkout`

Send `{ "plan": "creator" }`, `"producer"` or `"network"`. Answers `{ "url" }`, Stripe's checkout page. `503` while `on_sale` is `false`. Changing and cancelling stay at `POST /api/billing/stripe/portal`.

## 8. Settings, owners only: `PUT /api/memberships`

Send only what changes, for example `{ "plans": { "creator": { "cents": 599 } }, "premiumUnit": "minutes" }`. A wrong value is refused with a reason and nothing is saved. `GET /api/memberships?settings=1` gives an owner every setting.

`GET /api/memberships/costs?month=2026-12` gives an owner what each member's episodes cost to make that month: `{ month, members: [{ user_id, email, standard, premium, ai_usd, voice_characters }] }`.

## What Codex owns, and what to know

- `/plans` still shows Free, Light and Glow. It needs to move to section 1 before the switch is turned on.
- The home page says "1 free episode a day" in its own words. Use `standard_per_day`.
- Buttons that need this contract: Create next episode, the membership and usage dashboard, the length picker.
