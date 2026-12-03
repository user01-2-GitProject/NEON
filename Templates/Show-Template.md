---
# NEON show template v1. Fill in the fields, delete the comments.
# Everything above the second "---" is structured data the app can turn
# into form fields later. Everything below it is free-form briefing.
title: "Show title"
tagline: "One sentence: what this show is and who it's for"
host:
  name: "Host name"
  persona: "Who the host is, e.g. a dry-witted former engineer"
  voice: "local:jimmy"        # local:<voice> | muse | openai:<voice>
co_host: null                 # same shape as host, or null for solo
audience: "Who listens, and what they already know"
tone: [conversational, curious, skeptical]   # 2-4 adjectives
length_minutes: 10
cadence: weekly               # daily | weekly | manual
language: en
explicit: false
segments:                     # running order; minutes are targets
  - name: Cold open
    minutes: 1
    notes: "Hook with the single most interesting item"
  - name: Main story
    minutes: 6
  - name: Quick hits
    minutes: 2
  - name: Sign-off
    minutes: 1
    notes: "Recurring catchphrase or call to action"
sources:                      # where episode material comes from
  - "Briefing docs attached to this show"
always:                       # rules every episode must follow
  - "Name the source when citing a fact"
never:
  - "Invent quotes or statistics"
  - "Read URLs aloud"
---

## About the show
Two or three paragraphs of background: the show's point of view, recurring
bits, inside jokes, and what a great episode sounds like.

## Example lines (optional)
A few lines in the host's voice, so the model can match the style.
