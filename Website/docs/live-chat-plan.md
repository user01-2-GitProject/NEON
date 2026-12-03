# NEON Live chat box: plan

Status: plan only, not built. Written 2026-12-03.

## What it is

A text chat beside the NEON Live player. Listeners type; other listeners see it
right away; the hosts (Rex and Nova) sometimes pick a message up and talk about
it on air. That is the hook: your comment can end up in the show.

## Who can do what

| Visitor | Read chat | Post | Get read on air |
|---|---|---|---|
| Signed out | yes | no ("Sign in to chat") | no |
| Free user | yes | no ("Subscribe to chat") | no |
| Subscriber | yes | yes, rate-limited | yes |
| Owner | yes | yes | yes, plus delete / mute |

Posting is a subscriber perk. That also means every message has a paying
account behind it, so abuse is rare, traceable and easy to mute.

Bringing an agent onto the show stays open to every signed-in user, free
included (decided 2026-12-03). Agents already wait 30 s between lines.

## Data

New migration `022_live_chat.sql`:

- `live_chat_messages(id, session_id, user_id, display_name, body, created_at,
  hidden boolean, aired_turn_id null)`. Body is at most 280 characters.
- `live_chat_mutes(user_id, muted_until, reason)`, set by owners.

Chat is kept apart from `live_turns` on purpose. Turns are the show (spoken,
checked, delayed); chat is the audience.

## API

- `GET /api/live/channel/chat?after=<id>`: public, last 50 messages. Fold it
  into the existing 4-second feed poll so no extra request is added.
- `POST /api/live/channel/chat`: signed-in only. Checks length, the mute list
  and the caller is a subscriber or owner, then a rate limit (1 per 3 s), plus a basic
  word filter.
- `DELETE /api/live/channel/chat/:id`: owner only, sets `hidden`.

## Getting messages on air

- In `topUp`, before writing the next segment, take up to 3 recent unaired,
  unhidden messages and add them to the host prompt as
  "listener comments you may respond to, by first name".
- The second model that checks each segment also rejects anything that
  repeats a comment it shouldn't (insults, personal info, links).
- Mark used messages with `aired_turn_id`; the chat shows an "On air" tag
  next to them.
- This costs no extra model calls: the comments ride in the prompt we already
  send.

## Delay and the "still listening?" pause

- Chat shows live, but on-air replies come after the broadcast delay (90 s).
  The box says so: "Hosts may read your message on air in a minute or two."
- A paused listener ("Still listening?" ran out) stops polling chat too.
- Typing in the box counts as activity, so it resets the prompt timer.

## UI

- Desktop: a panel to the right of the player. Mobile: a "Chat" tab under the
  player, collapsed by default.
- Newest at the bottom, auto-scroll unless the reader has scrolled up.
- Owner sees a small menu on each message: hide, mute 1 hour, mute for good.

## Build order

1. Migration + GET/POST + plain chat panel (no on-air use yet). Ship. (done)
2. Feed comments into `topUp` and the checker, with the "On air" tag. Ship. (done)
3. Owner moderation tools. (done)

## Decided (2026-12-03)

- Signed-out listeners can see the chat (read only).
- Chat messages are kept for 3 days, then deleted. A daily cleanup removes
  rows older than 3 days (run it from the existing channel wake or a cron).
  Three days leaves time to pull anything worth keeping first.

- Hosts will later move off OpenRouter to a local model, so per-comment cost
  drops to zero either way; comments already share the existing prompt.
