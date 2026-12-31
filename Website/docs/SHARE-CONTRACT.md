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
  "download": "https://…/api/episodes/…/audio?feed=…&download=1",
  "picture": { "card": "https://…/share-art/episode/…/card.jpg?v=…", "square": "https://…/square.jpg?v=…" },
  "apps": [{ "id": "x", "label": "X", "href": "https://x.com/intent/post?…" }],
  "qr": { "svg": "https://…/qr/episode/…?t=83", "png": "https://…/qr/episode/…?format=png&t=83" },
  "subscribe": { "feed_url": "https://…/feed/…", "apps": [{ "id": "apple", "label": "Apple Podcasts", "href": "…" }] },
  "embed": { "preview_url": "https://…/embed/episode/…?t=83",
    "shapes": [{ "id": "wide", "label": "For a post", "width": "100%", "height": 200, "html": "<iframe …></iframe>" }] },
  "widget": { "html": "<script async …></script>" }
}
```

What the menu needs, top to bottom:

1. **Make a video clip,** only for the person who may (section 11). Then a big **Copy link** and six app tiles. Everything else is folded away, so it's easy for anybody.
2. **Copy link.** `link`. For an episode, a tick box "Start at 1:23" with the player's place, when `can_start_at`. Tick it and call `shareMenu` again with the seconds. Under it, **Download episode** (`download`), also beside Share on the episode's page: anybody may, for a published episode of a show that's up. The file is named "Show - Episode.mp3". `null` for a show, for NEON Live, and for audio kept somewhere else.
3. **Apps.** `apps`, in the order given: Text, Facebook, WhatsApp, X, Email, Reddit, LinkedIn, Messenger, Threads, Bluesky, Telegram, Pinterest, Tumblr, Mastodon. Show the first six, and the rest under "More places", with the phone's own share sheet last (`navigator.share(native)`, straight from the tap). Text and Messenger only work on phones: leave them out on a computer. `lib/brand-icons.ts` has the marks. Open `https` ones with `target="_blank" rel="noopener"`.
4. **Follow in a podcast app.** `subscribe.apps`, then `feed_url` with a Copy button. `null` for NEON Live. Show Overcast and Pocket Casts on phones only: they do nothing on a computer without the app.
5. **Player for your website.** `embed.shapes`: pick a shape, show `preview_url` in a frame that size, Copy `html`. `null` means this show's players are switched off: leave the part out.
6. **Player for a whole website.** Copy `widget.html`: the small corner player that opens. Beside it, a link to the setup page (section 8) for every other choice. `null` when players are switched off.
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

## 3. The floating player for a whole website: `/widget.js`

```html
<script async src="https://needlesslyengineeredonlinenetwork.com/widget.js" data-show="SHOW ID" data-position="bottom-right" data-size="compact"></script>
```

- **What it plays:** `data-show` (always its newest episode), `data-episode`, or `data-station`.
- `data-position`: `bottom-right`, `bottom-left`, `top-right`, `top-left`, or `bar`. `data-size`: `compact` or `expanded`. `data-width`: 280 to 480, for a corner.
- **Jimmy's pick (Dec 30): the small corner player that opens into the big one.** Small, open, and open with "Up next" showing. Going between them never touches the sound.
- **Moving it:** on a computer, drag the dots and it goes to the nearest corner. With the keyboard, Tab to the dots and press an arrow key. Not on phones, where it's nearly as wide as the screen.
- **It keeps off the page's own things.** It moves above or below fixed bars, chat buttons and cookie notices, also ones that turn up late. If the keyboard lands on something under it, the page scrolls that into the open.
- **From page to page** it carries on at the same second. See "What browsers allow" below.
- At the end of an episode the next one starts after ten seconds, unless the visitor chooses something else.
- It waits for the page to finish loading, adds one frame, and stays hidden until the player is ready. If the show is gone, switched off, or the website blocks frames, nothing is left behind.
- **What it stores,** only in the visitor's browser, on that website. Until the tab closes: the episode, the second, the speed, and whether they opened or closed it. Between visits: only the corner, and whether they like the list showing. Never what they listened to. A new visit starts at the size the website chose. Opening the small one always shows the list.

**What browsers allow.** A website that loads a new page stops everything on the old one, so there is always a short gap. Then the browser decides whether sound may start by itself. Chrome and Edge allow it once the visitor has clicked anything on that website, and it plays on (tested). Safari, and sometimes Firefox, want one press on each new page: the player shows its place and says "Press play to carry on". It can't go along from one website to a different one: browsers keep websites apart on purpose.

## 4. Pasted links and previews

- Episode, show, listen and Live pages carry the oEmbed tag (`GET /oembed?url=…`), so WordPress and others turn a pasted link into a player by themselves. Some sites only do it for services on their own list. NEON isn't on any yet: the list at oembed.com takes requests, which is Jimmy's call after launch.
- Previews use one 1200 × 630 card: cover, show name, title, NEON. If you make a new public page for an episode or a show, reuse its `generateMetadata`.

## 5. Settings for a show's maker: `/api/shows/{id}/embeds`

`GET` answers `{ "allowed": true }`. `PUT { "allowed": false }` stops the show's players everywhere. The show's own page, its links, previews and feed carry on. For the maker, owners and staff; anyone else gets `404`. Suggested words: "Let other websites play this show".

## 6. The player on NEON's own pages

Built, on every page: `components/MiniPlayer.tsx` in `app/layout.tsx`, over one shared audio source, `lib/player-store.ts`. Please don't add a second audio element. It behaves like the floating player above: small, open, "Up next", dragging to any corner on a computer. On phones it's a bar above the bottom buttons, which opens upwards.

- **The sound never stops** while people move around NEON, as long as links use `next/link`. A plain `<a href="/…">` or a form that loads a new page restarts the site: the player then comes back at the same second, by the same browser rules as above.
- **Between visits** it remembers its corner and, for a week, the episode and the second. It comes back small and paused, so it doesn't lie over the page. An episode only its maker can hear is never written down.
- It steps aside while the page shows that episode's own controls (`useReportControls`).

What pages can call, all from `lib/player-store.ts`:

| Call | What it does |
|---|---|
| `toggleEpisode(track, from?)` | Play or pause. `from`: seconds, for a first play |
| `toggleStation()` | Tune in to NEON Live, or pause it. Please put this behind the buttons on `/live` when the station has songs |
| `playNext()` | The next in the queue |
| `usePlayer()` | Everything it knows: `track`, `playing`, `time`, `queue`, `station: { on, dj }`, `waiting` (wants a press) |

`GET /api/episodes/{id}/queue` answers `{ "episodes": [Track] }`: up to ten that follow it on the show's page, newest first. The player asks by itself.

**Not built:** a Share button on it (yours: open the menu above with `usePlayer().time`), and a place that follows a signed-in person to another device.

## 7. For the station

Every player is finished except for the sound. Make `stationNow()` in `lib/station.ts` answer from the song list and the clock: the DJ, the song, its address, when it began and how long it is. All players then join mid-song and move to the next one together.

**The ON AIR sign** is lit only while a song is really on: the station says so, and the song hasn't run its length. When a song ends and nothing follows, or the station can't be reached, it goes dark. Nothing else may light it.

## 8. The setup page

Yours to build. The working parts are three calls in `lib/share-links.ts`, which any page can import:

```ts
const choice = embedChoice({ kind: "show", id, form: "corner", size: "compact", corner: "bottom-right", width: 340 });
const { html, preview_url } = embedCode(choice, title);
EMBED_LIMITS // how far each number goes
```

| Choice | Values | Goes with |
|---|---|---|
| `kind`, `id` | `show`, `episode`, `live` (no id) | all |
| `form` | `inline`, `corner`, `bar` | all |
| `size` | `compact`, `expanded` | all |
| `corner` | `bottom-right`, `bottom-left`, `top-right`, `top-left` | `corner` |
| `width` | inline 240 to 1200, or empty for the full column; corner 280 to 480 | `inline`, `corner` |
| `height` | 60 to 800 | `inline` |
| `at` | `83` or `1:23` | `inline` episodes |

- **Live preview:** put `preview_url` in an `<iframe>`, about 640 high, and change its address when a choice changes. It's a sample website running the very code people copy, and everything in it works, dragging too.
- **Code:** `html`, with a Copy button.
- Pass a form's raw values to `embedChoice`: it corrects anything out of range. `null` means nothing was picked yet.
- Leave out a choice of colors: NEON has one look (Jimmy).

## 9. Who changes what

| Looks: change freely | Working parts: ask Claude |
|---|---|
| `lib/embed-style.ts`: every player on other websites | `lib/embed-script.ts`, `lib/embed-page.ts`, `public/widget.js` |
| `app/player.css`: the player on NEON's pages, and `.on-air` | `components/MiniPlayer.tsx`, `lib/player-store.ts`, `lib/player-place.ts` |

No script reads a class or a color, so a new look can't break the sound. Two things to keep: `[hidden]` stays hidden, and `#grip` and `.mini-player-grip` stay big enough to grab. If a floating player gets taller, change `EMBED_SIZES` at the top of `lib/embed-style.ts`. The font files are in `public/embed-files/`; a player can't use the website's own styles, because it's a page of its own on somebody else's website.

## 10. The mobile app

The same player sits above the bottom buttons: `MobileApp/components/PlayerBar.tsx`, over one source of sound, `MobileApp/lib/player.tsx`. It opens, lists what's up next, starts the next episode by itself, keeps the place for a week, and plays NEON Live with its DJ and sign. It uses the same two addresses as the website: `/api/episodes/{id}/queue` and `/embed/live/now`, so please keep their answers the way they are: people have older apps on their phones. The looks are the styles at the bottom of that one file.

## 11. Video clips

`/episodes/{id}/clip` makes a tall 1080 × 1920 video of a part of a published episode: the cover, the words as they're said, "AI-made show" and NEON's address. The look is `lib/clip-video.ts`.

- **It's made in the maker's own browser.** Nothing is uploaded, nothing runs on NEON's servers, and NEON posts nothing: the person sends the video themselves.
- **Who is offered it:** the show's maker and NEON's owners (`lib/clip-access.ts`). The page uses only what the episode's own page already plays and prints. Where a show's players are switched off for other websites, nobody else can open it.
- **When each word is said** is worked out from the pauses in the sound (`fitWords` in `lib/clip.ts`). In tests on made-up voices half the words are within a tenth of a second.
- **Browsers:** Chrome, Edge and Safari 16.4 or newer, and Firefox on a computer. Any other says so politely.
- It asks for the sound from its second byte, so making a clip never counts as a play.
- "Your episode is ready" on the show's page links to it. When an episode ends, the player asks "Did you like it? Send it to a friend." for eight seconds before the next one starts. On a locked phone the next one starts at once.
