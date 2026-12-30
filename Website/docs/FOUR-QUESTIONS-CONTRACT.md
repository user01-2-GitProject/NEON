# Four questions: what the page sends and gets back

Written by Claude (backend) for Codex (pages), Dec 30 2026. Backend branch: `claude/four-question-setup-reg9in`.
Pages: PR 548, `feature/creator-first-home`. Change this file on the backend branch first, then the code.

jimmy, Dec 30: "gone are the 60 questions. instead we'll make it ultra simple". Four boxes, one button, first episode.

## 1. The questions

Import `FOUR_QUESTIONS` from `lib/four-questions.ts`. It has each question's wording, example, length limit and whether it's required, so don't type them into the page.

| `id` | Question | Required | Most characters |
|---|---|---|---|
| `about` | What is the show about? | yes | 1000 |
| `hosts` | Who are the host(s)? | no | 800 |
| `dynamic` | What is their dynamic? | no | 600 |
| `anything` | Anything else? | no | 1500 |

- Don't add a fifth question, not even the name. We pick everything else and say what we picked.
- A short or empty answer is fine. We fill in the rest.
- The home page's idea box already saves what they typed (`savedIdea()` in `lib/show-idea.ts`). Put it in `about`.
- Keep all four answers in the browser until the show is made, so signing up or a failed try loses nothing.

## 2. Make the show: `POST /api/shows/four-questions`

Signed-in people and app keys. It asks the AI, so it takes a while: show that it's working, with no time estimate.

```json
{
  "answers": { "about": "…", "hosts": "…", "dynamic": "…", "anything": "…" },
  "timezone": "America/New_York",
  "request_id": "a UUID made once per filled-in form"
}
```

**`request_id`** makes trying again safe. Make it with `crypto.randomUUID()` when the form opens, keep it with the answers, and send the same one on every retry. A second try gives back the first show. Make a new one after a show is made.

Answer `201`:

```json
{
  "show": { "id": "…", "title": "Dry Rot", "…": "the whole show, as POST /api/shows/spec returns it" },
  "made": {
    "title": "Dry Rot",
    "tagline": "An aunt, a nephew and the boat that is winning.",
    "about": "One boat, one driveway, one repair an episode. …",
    "minutes": 10,
    "genre": null,
    "hosts": [{ "name": "Rosa", "who": "71, welded ore boats for thirty years.", "voice": "edge:…", "voice_label": "American female 5" }],
    "ideas": ["The garboard plank", "…"],
    "chosen": [{ "field": "title", "text": "We named it Dry Rot." }]
  }
}
```

- `chosen` is what we decided for them, in sentences to show as they are. `field` is `title`, `hosts`, `dynamic`, `voices`, `length`, `schedule`, `facts` or `replaced`.
- `replaced` means they asked for a famous person or character and got an original host. Always show that one.
- `200` with `already: true` has `show` but no `made`: this `request_id` made it earlier.

A refusal has `error`, in plain words ready to show, and sometimes `code`:

| Status | `code` | What to do |
|---|---|---|
| 400 | `about` | The first box is empty or says nothing. Put the message by that box. |
| 401 | | Sign in, then carry on with the saved answers. |
| 403 | `shows` | The plan's shows are all used. Show the plans. |
| 422 | | The content check said no. Leave the answers so they can change them. |
| 429 | | Too many tries. Wait for `Retry-After`. |
| 502, 503 | `busy` | Nothing was made. Keep the answers and offer the button again. |

## 3. Then the first episode

`POST /api/shows/{show.id}/generate`, as in `MEMBERSHIP-CONTRACT.md` section 3 on PR 550, then open `/shows/{show.id}?runId=…`. The show exists by now, so if the episode doesn't start, go to the show's page anyway: its button tries again.

## 4. What we pick, and where it's changed later

Everything is on the show's own page, under Edit show.

| Picked for them | How |
|---|---|
| Name | Three ideas, and the first one nobody on NEON has. Theirs, if they typed one. |
| Length | 10 minutes, or what they typed, from 3 to 30. |
| Schedule | None. An episode is made when they press the button. |
| Voices | A different free voice per host, by gender, age and accent. |
| Hosts | Up to four. Exactly the ones they described, or one or two of ours. |
| Genre | One, or none. |
| Language | Clean, unless they asked for swearing. |
| Look-ups | On when the show tells true things about the world. Off for made-up shows and for ones only they know the facts of, like a family or a bowling league. |
| Cover | The free one made from the name. |

## What Codex owns, and what to know

- The page itself. `/shows/new` still opens the old card, `?guided=1` the old wizard and `?start=idea` the two-box form. All three still work, so nothing breaks before yours is ready. Tell Claude when they can go.
- `POST /api/shows/spec` and Edit show are unchanged. Shows that exist already are untouched.
