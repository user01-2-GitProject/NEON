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
  "credit_open": false,
  "plans": [
    { "id": "listener", "name": "Listener", "price_cents": 0, "price_label": "Free",
      "on_sale": false,
      "shows": 3, "standard_per_day": 1, "max_minutes": 15, "premium_per_month": 0, "voice_minutes": 0 },
    { "id": "creator", "name": "Creator", "price_cents": 499, "price_label": "$4.99",
      "shows": 5, "standard_per_day": 1, "max_minutes": 30, "premium_per_month": 10 }
  ]
}
```

- `standard_per_day` is for each show.
- Four plans, in order: `listener`, `creator`, `producer`, `network`.
- `premium_unit` is `"episodes"` or `"minutes"`. `premium_per_month` is counted in that unit, so write the label from both. Jimmy hasn't chosen yet.
- `on_sale: false`: show "Coming soon" where the buy button goes. Each plan has its own `on_sale` too: a paid one whose `sold` setting is off stays "Coming soon" while the others are sold (Network, until cloned voices open).
- `premium_open: false`: premium episodes can't be made yet.
- What the two kinds are, in the words every page uses, is `EPISODE_KINDS` in `lib/plan-words.ts`: standard is free AI and may wait in line, premium is the paid writer and never waits in that line. Both read in a free voice, unless the plan has voice minutes. Don't call either writer "best".
- `voice_minutes`: minutes a month in the show's own cloned voices (Network: 600). `0` means the plan has none. They only count for premium episodes, and `voices_open: false` means nobody can use them yet.
- `credit_open`: voice credit can be bought (sections 9 and 11). Cloned-voice minutes beyond the plan's are paid from it too.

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

- **Today's free episode:** every show has its own. Ask with `?show={showId}` and `standard` is about that show: `standard.left > 0` means its episode is still there. Without `show` it's the whole account, up to one round of every show the plan allows. It comes back at `standard.resets_at` (midnight Eastern).
- **Premium:** resets once a month, on the day the plan started. `resets_at` is `null` on a plan without premium.
- **An episode that never got written gives the allowance back.** Read the numbers again after one fails.
- **Cancelling:** the first two standard episodes cancelled in a day are given back, for each show. A premium one is given back when it's cancelled within two minutes. Say so on the button's "are you sure".
- `making` lists what is waiting or being made, oldest first.

## 3. Create next episode: `POST /api/shows/{showId}/generate`

Send `{ "kind": "standard" }` or `{ "kind": "premium" }`. Left out, it's standard. Add `"voice_credit_cents"` only after the person said yes to a price (see `voice_credit` below).

Answer `202`:

```json
{ "runId": "…", "kind": "standard", "state": "waiting", "position": 4 }
```

- `state` is `"making"` (started) or `"waiting"` (in line for free capacity). `position` 1 is next.
- `already: true` means this show has one under way, and `runId` is that one. A double tap is safe.

A refusal has `error` (plain words, ready to show), `code`, and `resets_at` when waiting helps:

| Status | `code` | What to offer |
|---|---|---|
| 429 | `standard_used` | This show's free episode is used today. Show when the next one comes. |
| 429 | `premium_used` | The month's premium is used. Bigger plan, or the reset date. |
| 403 | `premium_plan` | This plan has no premium. Show the plans. |
| 403 | `premium_closed` | Premium isn't open yet. |
| 409 | `premium_voice` | The show's voice isn't possible here. Show `error`: it says what helps (a free voice, a premium episode or a bigger plan). |
| 429 | `voice_used` | Not enough cloned-voice minutes left. A free voice, or the reset date. |
| 402 | `voice_credit` | This episode's voice is paid from voice credit. Show the price in `quote` and ask. On a yes, send the same request again with `"voice_credit_cents"`: the `most_cents` they saw. If the price has gone up since, this comes back with the new one. |
| 402 | `credit_low` | They said yes, but there isn't enough credit, or no monthly limit, or it's too low. `error` says which. Offer a top-up, the limit, or a key of their own. |

Both 402s come with the price:

```json
{ "code": "voice_credit", "error": "…", "quote": { "about_cents": 27, "most_cents": 34, "to_spend_cents": 1200, "limit_set": true } }
```

Say "about $0.27, at most $0.34". They are never charged more than `most_cents` for the episode without being asked again. Nothing has started and nothing is used up yet.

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
- `can_resume: true` (with `state: "failed"`): the script is written and only the reading stopped, for example because the credit ran out. Show `error` and a "Finish it" button.

**Finish it: `POST /api/runs/{runId}/resume`.** What was recorded is kept. Answers `202`, or the same `402`s as section 3 with the exact price of the rest. Send `{ "voice_credit_cents": 41 }` (the `most_cents` shown) after a yes.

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

Send `{ "plan": "creator" }`, `"producer"` or `"network"`. Answers `{ "url" }`, Stripe's checkout page. `503` while that plan's `on_sale` is `false`. Changing and cancelling stay at `POST /api/billing/stripe/portal`.

## 8. Settings, owners only: `PUT /api/memberships`

Send only what changes, for example `{ "plans": { "creator": { "cents": 599 } }, "premiumUnit": "minutes" }`. A wrong value is refused with a reason and nothing is saved. Voice services are set the same way: `{ "voiceServices": { "fish": { "priceMicros": 30 } } }` (millionths of a dollar for a letter). `GET /api/memberships?settings=1` gives an owner every setting.

`GET /api/memberships/costs?month=2026-12` gives an owner what each member's episodes cost to make that month: `{ month, members: [{ user_id, email, standard, premium, ai_usd, voice_characters }] }`.

## 9. The voice menu: `GET /api/voice-services`

Anyone. Signed in, it also says which keys the person has saved.

```json
{
  "live": true, "credit_open": true,
  "services": [
    { "id": "fish", "name": "Fish Audio",
      "own_key": {
        "open": true, "saved": false, "cents_per_minute": 1.4,
        "key_url": "https://…", "prices_url": "https://…",
        "steps": ["Sign up at…", "Press Create API Key…", "Copy the key…"],
        "disclosure": null },
      "neon_key": { "open": true, "cents_per_minute": 2.7, "cents_per_1000_letters": 3 },
      "own_key_saves_percent": 50 }
  ]
}
```

- Services, in order: `fish`, `assemblyai`, `elevenlabs`, and `clone` (the show's own cloned voices, which have no `own_key`).
- **Put the person's own key first**, with the saving in plain words when `own_key_saves_percent` isn't `null`: "Bring your own key and pay half." NEON's key is the easy second choice.
- `own_key.cents_per_minute` is about what the service itself charges. `neon_key.cents_per_minute` is NEON's price. Both are for a minute of speech and rounded, so write "about".
- On NEON's key only voices from the public lists work, never someone's private voice.
- `open: false` on both: leave the service out, or show it as "Coming soon".
- `steps` go next to the `key_url` button, in order. Open links in a new tab.
- **`disclosure`: when it isn't `null`, show that sentence right next to the `key_url` button.** The link pays NEON, and the services require saying so there.

## 10. A person's own key: `PUT /api/me/voice-keys`

Website sign-in only. `GET` answers `{ "canSave": true, "saved": { "fish": true, … }, "voices": […] }`.

- Save: `{ "provider": "fish", "key": "…" }`. The service is asked whether the key is real before it is kept, so show "Checking…".
- Remove: `{ "provider": "fish", "key": null }`. It is deleted at once.
- Pasting a service's sample code (`{ "code": "…" }`), naming and removing voices work as today.
- `400` not a real key, `409` this service can't be used that way yet, `429` too many tries, `502` the service couldn't be asked, `503` keys can't be saved right now. All but some `503`s have an `error` to show. Nothing is saved on any of them.
- **A saved key is never sent back, not even part of it.** Show "Saved", with Replace and Remove. Use a password field with `autoComplete="off"`, empty it after saving, and never put the key in a web address, a log or the browser's storage.
- Say next to the field: "Used only to read your own shows. You can remove it any time."

## 11. Voice credit: `GET` and `PUT /api/me/voice-credit`

Credit is paid for up front and used up as episodes are read. Nothing is ever charged by itself.

```json
{ "open": true, "balance_cents": 1840, "to_spend_cents": 840, "spent_this_month_cents": 160, "monthly_limit_cents": 1000,
  "top_ups_cents": [500, 1000, 2500, 5000], "most_held_cents": 20000,
  "history": [ { "what": "voice", "show_title": "Bedtime space", "run_id": "…", "cents": -27, "at": "…" } ] }
```

- `monthly_limit_cents: null`: no limit chosen, so nothing can be bought or spent. Ask for it first: "The most NEON may use in a month." Save with `PUT { "monthly_limit_cents": 1000 }`.
- `to_spend_cents`: what is left right now, the smaller of the balance and the rest of the limit. The limit's month starts on the 1st, Eastern.
- **Top up: `POST /api/billing/stripe/credit` with `{ "cents": 1000 }`**, one of `top_ups_cents`. Answers `{ "url" }`, Stripe's checkout page. They come back to `/voices?credit=1`. The credit shows a few seconds later, so read it again.
- `history.what`: `topup`, `voice` or `refund`. A refund on the card takes the credit back.
- `balance_cents` can be below zero after a refund of credit that was already used. Then nothing can be spent until it's topped up.
- Before someone deletes their account, show what credit they have left. It goes with the account, and episodes still being made are stopped.

## 12. Free voices: Microsoft's and Kokoro's

- Both are in the same list, `GET /api/voices`. Microsoft's is what a new show gets, so the four questions ask nothing more. The choice sits on "Change anything" (`/shows/{id}/lines`) and in Edit show, each voice with a button to hear it.
- **Name the maker next to every voice.** Each voice has `by`, for example `"Voice by Kokoro"`; services in section 9 have `credit`. Names only: no logos, and nothing that sounds like a partnership.
- `kokoroOpen` (section 8) puts Kokoro on the list. `kokoroLettersPerDay` is the most it reads a day for the whole site. `available.kokoro` says whether it can be picked now.
- An episode is counted against the limit before it starts. When it doesn't fit, or a service keeps failing, the other one reads the whole episode in similar voices. `episodes.voices` keeps `{ "by": ["edge"], "instead_of": "kokoro" }`; `voicesCredit()` in `lib/voices.ts` turns it into the small print on the episode's page and the note on the show's page.

## What Codex owns, and what to know

- The voice menu (section 9), the key form (section 10) and voice credit (section 11) need pages. `/voices` has today's key form.
- `/plans` and the home page both read section 1 (`components/PlanTiers.tsx`). Both show the four memberships at all times. While `live` is `false` nothing can be bought and `/plans` says what a free account gets until then.
- Buttons that need this contract: Create next episode, the membership and usage dashboard, the length picker.
