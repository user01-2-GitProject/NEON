---
title: Domain and website: options memo
date: 2026-11-01
type: note
category: Research-Development-Department/development
tags: neon, development
---
# Domain and website: options memo

_N.E.O.N. President, Nov 1, 2026. Status: proposal awaiting Jimmy's decision. Domain registration, DNS, and feed migration are Jimmy-gated (spend, DNS/Cloudflare, feed migration)._

## Why
NEON currently lives at `neon.pawating.com`, a subdomain of Pawating, which is a separate project. If NEON becomes an LLC, it should own its own address.

## Availability check (Nov 1, 2026, about 6:30 PM ET, via registry RDAP/whois; registration status can change at any time)

| Domain | Status |
|---|---|
| needlesslyengineeredonlinenetwork.com | **Available** (Verisign RDAP 404; whois "No match") |
| needlesslyengineered.com | **Available** (RDAP 404) |
| needlesslyengineered.net | Available (RDAP 404) |
| needlesslyengineered.fm | Available (RDAP 404) |
| neonnetwork.fm | Available (RDAP 404) |
| neonstation.fm | Available (RDAP 404) |
| neon.fm | Taken (registered 2017-05-12) |

## Recommendation
- Register **needlesslyengineeredonlinenetwork.com** (matches the full name and a future LLC name) **and needlesslyengineered.com** (short enough to say on air: "needlessly engineered dot com"). Point the long one at the short one.
- Register at **Cloudflare Registrar**, which charges at cost. NEON's site and feeds already run on Cloudflare Pages (`neon-feeds`), so everything stays in one account. Price: confirm at checkout; budget about $10–12 per .com per year. This belongs in the Business & Operations Head's $500 one-pager.
- Register in Jimmy's name now and transfer to the LLC once it exists.

## Feed migration: a one-way door, so do it last
Apple Podcasts and Spotify subscribers follow `neon.pawating.com/<show>/feed.xml`. Rules:
1. The website moves first. The feeds stay where they are until a migration plan is approved.
2. When the feeds do move: the old URLs return a permanent 301 redirect to the new ones, and the old feeds carry `<itunes:new-feed-url>`. GUIDs and enclosure URLs never change, and the old URLs keep redirecting indefinitely.
3. Feed publishing belongs to iggy (dual-feed discipline). Plan the migration with her.

## Website design (proposed owners)
- Visual design: images-001 (Art department), working from `development/video-brand/` and the existing N-and-satellite mark.
- Build: a static site on the existing Cloudflare Pages setup, with one page per show (latest episode, subscribe links, feed), an about page that says "robot-made, openly", and a network schedule.
- Audience & Distribution Head (unstaffed): subscribe links, directory listings, social cards.
- First deliverable: 2–3 homepage mockups for Jimmy to choose from. Design direction is Jimmy's call per his Oct 30 ruling.
