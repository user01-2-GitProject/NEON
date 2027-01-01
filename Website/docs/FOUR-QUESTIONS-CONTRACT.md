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
- Next to a host's `voice_label`, `voiceBy(voice)` from `lib/voices.ts` names its maker.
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

### Work it out first, make it later, as the page does

jimmy, Dec 30: after the four questions, "go straight into the 'change anything else about the show' menu/page", with a button that makes the show as is.

1. Send the body above with `"step": "plan"`. It asks the AI and saves nothing. `200` answers `{ "plan": { "spec": { … }, "kokoro": false, "machines": false, "chosen": [ … ] } }`.
2. Show the lines with `readLines(spec, kokoro)` and change them with `changeLines(spec, changes, kokoro)`, both from `lib/show-lines.ts`. No request is needed. Keep the plan in the browser with the answers it came from (`savePlan`, `savedPlan`), so the AI is asked once for each set of answers.
3. Send `{ "spec": { … }, "request_id": "…" }`. That makes the show without the AI and answers `201` with `show`. The refusals are the ones above, and `409` when another show of theirs has that name.

Covers are optional and need the show to exist, so the page holds both pictures and sends them right after step 3, before the episode: `POST /api/shows/{id}/artwork` and `…/artwork?episode=1`, form field `file`.

## 3. Then the first episode

`POST /api/shows/{show.id}/generate`, as in `MEMBERSHIP-CONTRACT.md` section 3 on PR 550, then open `/shows/{show.id}?runId=…`. The show exists by now, so if the episode doesn't start, go to the show's page anyway: its button tries again.

## 4. What we pick, and where it's changed later

Everything can be changed on the page in section 5, and in Edit show, which is under Advanced options on the show's page.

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

## 5. The optional page: change, like or dislike any line

jimmy, Dec 30: an edit page "for them to identify what they like and dont like a bit easier but we want as little friction as possible getting shows up and running".

It's the step right after the four questions, where the button that makes the show is always in view and changing anything is optional. It's also a link on the show's page and next to the finished first episode. It lists what we chose as plain `name: value` lines. The next episode follows every change.

### Read: `GET /api/shows/{id}/lines`

```json
{ "groups": [
  { "id": "host.0", "label": "Bram", "lines": [
    { "key": "host.0.talks", "label": "How they talk", "value": "Leans in. Never finishes a story.",
      "kind": "text", "max": 220, "required": true, "can_rate": true, "feeling": "like" },
    { "key": "host.0.voice", "label": "Voice", "value": "edge:en-GB-ThomasNeural",
      "kind": "choice", "choices": [{ "value": "edge:…", "label": "British male 2" }],
      "required": true, "can_rate": false, "feeling": null }
  ] },
  { "id": "ideas", "label": "Coming up", "lines": ["…"],
    "add": { "key": "ideas.new", "label": "Add: episode idea", "max": 140 } }
] }
```

- Show the groups and lines in the order they come, with `label` and `value`. For a `choice`, show the matching choice's `label`. Never show `key`.
- Groups: The show, How it sounds, one for each host, Their dynamic, Every episode, Coming up, Stays the same, Facts and anything else.
- Samples: `GET /api/voices/sample?voice=edge:…` plays a few seconds of any free voice, the same words for each. A clip is made once, then kept, so a press costs nothing. `components/useHearVoice.ts` plays them one at a time and pauses the little player, which keeps its place. Sterling's, paid and cloned voices answer `404`.
- An empty `value` is a choice nobody made yet. Show it as an empty line they can fill in.
- `can_rate` lines get like and dislike buttons. `feeling` is `"like"`, `"dislike"` or `null`.
- Older shows have only their name, description, length, genre, host names and voices here. The rest of theirs stays in Edit show.

### Save one line: `PATCH /api/shows/{id}/lines`

```json
{ "changes": [{ "key": "host.0.talks", "was": "Leans in. Never finishes a story.", "value": "Whispers. Always finishes." }] }
```

- Save each line as they leave it or tap it. No Save button for the whole page. Up to 40 changes can go together, and then it's all or none.
- **Always send `was`**, the value the page showed.
- Like, dislike or take it back: `"feeling": "like"`, `"dislike"` or `null`, with or without a `value`.
- Remove a list item: send it with an empty `value`. Add one: send the group's `add.key` with a `value` and no `was`.
- Changing a line clears its like or dislike.
- `200` answers `{ "groups": […] }`, the whole page as it is now. Draw from it, because item numbers move up after a removal and a renamed host changes in other lines too.

| Status | `code` | What to do |
|---|---|---|
| 400 | `value` | The value doesn't work. Show `error` by the line named in `key`, and keep what they typed. |
| 409 | `changed`, `unknown` | It was changed somewhere else. Draw the `groups` that came along and let them try again. |
| 409 | | Another show of theirs has that name. |
| 404 | | Not their show, or signed out. |
| 422 | | The content check said no. |

## What Codex owns, and what to know

- The pages are built: the questions are `components/QuickShow.tsx`, the lines are `components/ShowLines.tsx`. Restyle both freely in `app/globals.css` (`.quick-show`, `.show-lines`). Every way into a new show opens the questions. The old card (`/shows/new?form=card`) and wizard (`?guided=1`) still work, but only the old card links to the wizard.
- `POST /api/shows/spec` and Edit show are unchanged. Shows that exist already are untouched.
