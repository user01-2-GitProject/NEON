# Sharing and embeds: what the pages can ask the backend for

Written by Claude (backend) for Codex (pages), Dec 30 2026. Backend branch: `claude/share-and-embed-vo48no`.
Pages: PR 548, `feature/creator-first-home`. Change this file on the backend branch first, then the code.

What leaves NEON is only what a visitor can already open: a show that is up, and its published episodes. Drafts, scheduled episodes and hidden shows answer `404`, exactly like something that doesn't exist. The rule lives in one place, `lib/sharing.ts`. **Private shows don't exist yet.** When they're built, their rule goes there and every player, preview, QR code and link obeys it.

## 1. The share menu: `GET /api/share`

Anyone, signed in or not. Ask with `?kind=episode&id=…`, `?kind=show&id=…`, `?kind=live`, or `?url=` any NEON address. Add `&t=83` (or `1:23`) to start an episode at a moment.
On the server, call `shareMenu(await shareTarget(sql, kind, id, SITE_ORIGIN), SITE_ORIGIN)` instead of fetching. `shareMenu` is in `lib/share-links.ts`, which has no server code, so a page can call it again when the moment changes.

```json
{
  "kind": "episode", "id": "…", "title": "A Bank Robber, a Shark, and a Stroller",
  "show": { "id": "…", "title": "Booked and Cooked" },
  "description": "A bank robber stays at the scene…",
  "native": { "title": "…", "text": "…, from Booked and Cooked on NEON", "url": "https://…/episodes/…?t=83" },
  "url": "https://…/episodes/…", "link": "https://…/episodes/…?t=83",
  "moment": 83, "can_start_at": true, "seconds": 552,
  "picture": { "card": "https://…/share-art/episode/…/card.jpg?v=…", "square": "https://…/square.jpg?v=…" },
  "apps": [{ "id": "x", "label": "X", "href": "https://x.com/intent/post?…" }],
  "qr": { "svg": "https://…/qr/episode/…?t=83", "png": "https://…/qr/episode/…?format=png&t=83" },
  "subscribe": { "feed_url": "https://…/feed/…", "apps": [{ "id": "apple", "label": "Apple Podcasts", "href": "…" }] },
  "embed": { "preview_url": "https://…/embed/episode/…?t=83",
    "shapes": [{ "id": "wide", "label": "For a post", "width": "100%", "height": 200, "html": "<iframe …></iframe>" }] },
  "widget": { "show_id": "…", "html": "<script async …></script>", "positions": ["right", "left", "bottom"], "sizes": ["compact", "full"] }
}
```

What the menu needs, top to bottom:

1. **Share…** Where `navigator.share` exists (phones, Safari), call it with `native` as it stands. Call it straight from the tap, so have the answer before the menu opens.
2. **Copy link.** `link`. For an episode, a tick box "Start at 1:23" with the player's place, when `can_start_at`. Tick it and call `shareMenu` again with the seconds.
3. **Apps.** `apps`, in the order given: X, Facebook, Threads, Bluesky, Reddit, LinkedIn, WhatsApp, Telegram, Text message, Email. `lib/brand-icons.ts` has marks for some. Open `https` ones with `target="_blank" rel="noopener"`.
4. **Subscribe.** `subscribe.apps`, then `feed_url` with a Copy button. `null` for NEON Live. Show Overcast and Pocket Casts on phones only: they do nothing on a computer without the app.
5. **Embed.** `embed.shapes`: pick a shape, show `preview_url` in a frame that size, Copy `html`. `null` means this show's players are switched off: leave the part out.
6. **Widget for a whole website.** Three choices (position, size) and Copy. Build the line with `widgetHtml(show_id, origin, position, size)`. `null` for NEON Live.
7. **QR code.** Show `qr.svg`. The Download button is a plain link to `qr.png`.

A `404` answer means it can't be shared: say `error`, and offer nothing.

## 2. The players

| Address | What it is | Sizes |
|---|---|---|
| `/embed/episode/{id}` | One episode. `?t=83` starts at a moment. | any width × 200, or 300 × 500 |
| `/embed/show/{id}` | The newest episode and a list of up to 20. `?list=0` leaves the list out (then 200 high). | any width × 420, or 300 × 480 |
| `/embed/live` | NEON Live. | any width × 200, or 300 × 500 |

A player fits its frame by itself, down to a 60-high bar. At the end of an episode it offers "Make your own show", the next episode and "Play again".

**When it can't play:** taken down or hidden, "This episode isn't available right now." Switched off, "{Show} plays only on NEON." with a link. A page already open finds out the next time its audio won't load, a new one within about a minute.

**What it stores:** nothing. No cookies, no storage, no Google Tag Manager, and NEON isn't told which website it's on. A play is counted the way every play is (one a day per listener, a one-way code, never the address itself) under a new source, `embed`: "Players on other websites". Nothing counts until somebody presses play.

**Only `/embed/` can be framed.** Every other page keeps `X-Frame-Options: DENY`. So please don't put other pages under `/embed/`: `middleware.ts` answers "Not found" to them on purpose.

## 3. The widget: `/widget.js`

```html
<script async src="https://needlesslyengineeredonlinenetwork.com/widget.js" data-show="SHOW ID" data-position="right" data-size="compact"></script>
```

- `data-position`: `right` or `left` (a corner), or `bottom` (a bar). `data-size`: `compact` or `full`. A full corner opens with the list of episodes, and starts small on a phone.
- It always has the show's newest episode, and carries on after the visitor opens another page of that website.
- It waits for the page to finish loading, adds one frame, and stays hidden until the player is ready. If the show is gone, switched off, or the website blocks frames, nothing appears.
- **What it stores,** in the visitor's own tab on that website, until the tab closes: the episode, the second, whether it was open, and whether they closed it. Closed means closed for the visit.

## 4. Pasted links and previews

- Episode, show, listen and Live pages carry the oEmbed tag (`GET /oembed?url=…`), so WordPress and others turn a pasted link into a player by themselves. Some sites only do it for services on their own list. NEON isn't on any yet: the list at oembed.com takes requests, which is Jimmy's call after launch.
- Previews use one 1200 × 630 card: cover, show name, title, NEON. If you make a new public page for an episode or a show, reuse its `generateMetadata`.

## 5. Settings for a show's maker: `/api/shows/{id}/embeds`

`GET` answers `{ "allowed": true }`. `PUT { "allowed": false }` stops the show's players everywhere. The show's own page, its links, previews and feed carry on. For the maker, owners and staff; anyone else gets `404`. Suggested words: "Let other websites play this show".

## 6. The mini player on NEON's own pages

It's already built and works on every page, and PR 548 keeps it: `components/MiniPlayer.tsx` in `app/layout.tsx`, over one shared audio source, `lib/player-store.ts`. The audio carries on from page to page, and the bar steps aside while the page shows that episode's own controls. Please don't add a second audio element: call `toggleEpisode`.

New on this branch: `toggleEpisode(track, from)` starts a first play at `from` seconds, and the episode page reads `?t=`. `EpisodePlayer` takes it as `startAt`.

What it doesn't do yet, and who has which part:

| Missing | Pages (Codex) | Backend (Claude) |
|---|---|---|
| A Share button on the bar | The button, opening the menu above with the current second | Done: `/api/share` |
| What plays next | Next button, "Up next" | The next episode of the same show. Not built. Proposal: `GET /api/episodes/{id}/next` |
| Carrying on after a reload, or on another device | Show "Carry on at 12:40" | A saved place for signed-in people. Not built. Proposal: `GET` and `PUT /api/me/listening` |
| NEON Live in the bar | One shared audio source for both | What's on now: `lib/station.ts` |

Say which of the two proposals you want first, and I'll settle the shapes here before building.

## 7. For the station

`/embed/live` is finished except for the sound. Make `stationNow()` in `lib/station.ts` answer from the song list and the clock, and it plays: it joins the song at the right second and asks again when it ends. `src` has to be playable without signing in.

## Before it goes live

- `db/d1/0027_share_embeds.sql` adds one column, `shows.embeds_off`. Nothing is removed. Everything works before it runs, except switching players off.
- `wrangler.jsonc` adds Cloudflare's picture resizer as `COVER_IMAGES`, for small covers: free up to 5,000 new pictures a month, and past that it refuses instead of charging, as long as the account stays on the free Images plan.
- Audio of a hidden show now stops for everyone with the old link. Before, only the show's page and feed stopped.
