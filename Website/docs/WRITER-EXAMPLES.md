# Example scripts for the writer

Written by Claude (backend) for Rockefeller, Dec 30 2026. The code is `lib/writer-examples.ts`.

The automatic writer reads one or two of these before it writes an episode for a show made from the four questions. They teach it how to write people, not what to write about. It picks the ones whose hosts and dynamic are most like the show's, so what matters is that they differ from each other.

## What helps most

- **Six to eight examples.** At least two with one host alone, the rest with two hosts. Every dynamic different: a teacher and a know-it-all, exes, a gossip and a skeptic, a father and daughter.
- **250 to 450 words each** (150 to 600 are accepted). A piece from the middle of an episode, not a whole one. No welcome, no sign-off.
- **A very narrow subject**, with real particulars in it: named tools, places, amounts, moments.
- **Hosts who can't be mixed up.** Cover the names: is it still clear who is talking? Different sentence lengths, different comparisons, different things they care about.
- **The dynamic happens and is never explained.** They interrupt, dodge, give in, go quiet. Something shifts between the first line and the last.
- **Uneven turns.** Some two words, some long. Broken sentences are fine.
- **Made-up people and made-up events.** No real or famous person, no real news, nothing from someone else's show or book.
- **Only words that are said out loud.** No stage directions, no bold, no headings. Write numbers the way they're spoken.

## The form

Plain text, exactly these labels. Each host's name in the script is spelled as under `Hosts:`.

```
Title: Nine, no, ten
About: The night ferry between two small islands and whoever is on it
Hosts:
Bram, 58, ticket man for thirty years, can't leave a mystery alone
Odile, 44, runs the snack counter, says as little as she can
Dynamic: He starts rumors about the passengers. She lets him, then ruins them with one fact.
Notes:
- Odile never uses more than eight words, so her one long line lands.
- He's wrong in a new way each time, not louder.
Script:
Bram: Fella on the top deck. Two umbrellas.
Odile: It's raining.
Bram: It's raining once, Odile.
```

- **Hosts:** a line each: the name, a comma, then who they are.
- **Dynamic:** one or two sentences, in the words a person would use to describe their own hosts. This is what a show is matched on.
- **Notes:** two or three lines on why it works. The writer reads them.
- **Script:** with two or more hosts, every line starts with a name and a colon. With one host, plain paragraphs and no name.

## Adding, swapping, switching off

No rebuild. Owners and staff, signed in or with an app key:

- `PUT /api/writer-examples/ferry-gossip` with `{ "text": "Title: …" }` adds it, or replaces the one with that name. Anything wrong with it comes back in plain words and nothing is saved.
- `PUT` with `{ "on": false }` switches it off and `{ "on": true }` back on. Nothing is ever deleted.
- `GET /api/writer-examples` lists them.

This works once the new version of the website is out. Until then, keep them as text files in this form and Claude tries them on the test copy.
