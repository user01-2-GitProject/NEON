# Deliverable Note: 2026-11-29-thread-neon-cross-show-one-pipeline.txt

**Date:** 2026-11-29 07:00 EST
**Platform:** Multi-platform (Twitter/X thread, Threads carousel, Instagram, Facebook, LinkedIn)
**Show:** NEON brand (cross-show / evergreen)
**Episode:** N/A — brand/pipeline thread
**Type:** Thread + cross-platform captions
**Step:** hooks-copy (rotation pointer 0)

## Contents
- Twitter/X: 9-tweet thread
- Threads (Meta): 8-slide carousel structure + caption
- Instagram: Feed post caption
- Facebook: Post text
- LinkedIn: Professional post with technical implementation details

## Brand Compliance
- Palette hexes cited exactly: Cream #F9F2E2, Navy #183341, Slate #3D5A7E, Gold #A8895E
- Circle-N stamp spec cited exactly: 18% width, 4% margin, bottom-right, JPEG q90
- Pipeline stages cited exactly: brief→research→script→art→QA→release→verify
- Audio pipeline: Kokoro TTS, `render_segments.py`, Rig/VPS, six voice configs
- Art pipeline: PIL + ffmpeg, clean art (no stamp) → promos (stamped) → quotes → clips
- Feed architecture: Cloudflare Pages, neon.pawating.com/<show>/feed.xml, RSS-first
- Social pipeline: Creative from Snap shelf → Pop reads cold from VPS → posts
- No location data
- No invented episode facts (this week's lineup cited from feed-verified episodes and projected items labeled)
- NEON ≠ Pawating (neon.pawating.com is public-facing domain)

## Related Assets
- No new art/assets needed — this is evergreen brand copy
- Existing shelf assets for all six shows support the thread (clean art, promos, clips, quote cards)
- Circle-N stamp asset: neon-circle-stamp-final.png (2026-11-27)

## Source
- NEON station pipeline (SOUL.md, ROLES.md, station/shows/ structure)
- Live feeds verified 2026-11-29 07:00 EST for all six shows
- Episode lineup for "this week" compiled from:
  - District Daily Dose: Ep 38-40 in feed, Ep 41 projected Mon Dec 1
  - Diamond Hands: Ep 46-47 in feed, Ep 49/50 projected Mon Nov 30 double
  - Never Hurt a Fly: Ep 1 live Nov 25
  - Rarely Make History: Ep 5 Nov 22, Ep 6 projected Nov 28, Ep 7 today Nov 29
  - The Going Rate: Ep 1-2 live Nov 12
  - Four Season Parenting: Ep 11/12 Longwood Gardens trip day Nov 28

## Usage Notes
- Evergreen brand thread — can run any week with updated "this week" lineup
- Threads carousel structure ready — Pop builds in composer
- LinkedIn version includes technical implementation details for professional audience
- All six show feeds referenced — Pop can link individually in replies
- Rotation: pair with evergreen hooks v4 for brand consistency