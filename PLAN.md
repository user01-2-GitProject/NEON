# NEON PLAN.md: the one plan every agent works from

Plan of record for launching the NEON website and mobile app.
Written by Claude for jimmy, Dec 4 2026. jimmy decides; this file just keeps everyone on the same page.

Older plans (Website/docs/LAUNCH-PLAN.md, Website/docs/PATH-TO-LAUNCH.md, Website/docs/PLAN.md, the Nov 23 PLAN.md in Drive) are background reading only. Where they disagree with this file, this file wins.

---

## 0. The current plan (Dec 30 2026): everyone gets a microphone

NEON is now a place to make your own podcast, publish it, and discover shows other people made. This section is the current plan, from jimmy's team assignments of Dec 30. **Where an older section below disagrees, this one wins.** Older lines it replaces are marked, and nothing was deleted.

**Nothing new goes live yet.** jimmy, Dec 30: "nothing is live yet we're gonna do 99% of the work before making it official". Build on branches. Don't put pieces of the new version on the live website.

**Under way now**
- **Codex:** the creator-first home page, [PR #548](https://github.com/user01-2-GitProject/NEON/pull/548).
- **Claude:** Phase 1 below, in its own task and on its own branch.

### 0a. Show production is paused
jimmy, Dec 30: "pause all production", "except for Diamond Hands. The current shows can act as examples and to 'prime the pump'".
- **Don't make new episodes of any NEON show except 5:01 Diamond Hands**, on the website or by hand. This covers every agent.
- **Existing shows and episodes stay up** as examples. Don't hide or delete any.
- **The schedules are off** on the website and stay off until jimmy says so. Don't switch one back on.
- Beating the S&P isn't an official NEON show and wasn't changed.

### 0b. Who owns what

**jimmy, owner and executive producer.** Works directly with everyone and has the final say: creative direction and product vision; final approval of designs, pricing and features; coordination between departments; testing and feedback; partnerships and business development; publishing and deployment decisions.

#### Codex: frontend and design
**Objective:** make NEON beautiful, intuitive and enjoyable to use.
**Owns:** visual components, layouts, CSS, animations, responsive design and user-facing interactions.

Phase 1, landing page
- [ ] Finalize creator-first homepage.
- [ ] Refine the "Everyone gets a microphone" hero.
- [x] Implement scroll-away masthead and sticky genre bar.
- [x] Organize and label podcast suggestions.
- [ ] Preserve existing typography and Art Deco identity.
- [ ] Standardize buttons, borders, spacing and colors.
- [ ] Place NEON Originals above Community until sufficient community content exists. *(Replaced Dec 30: jimmy wants Community, with its Create, Discover and Discuss pictures, right under the landing section and the latest Originals below it. Later that night: no "Community shows" heading, community and NEON shows together in small white boxes under the pictures, then straight into the show covers.)*
- [ ] Finalize membership presentation.
- [ ] Complete mobile and desktop testing.

Phase 2, user experience
- [ ] Redesign podcast creation experience.
- [ ] Creator dashboard.
- [ ] Public creator profiles.
- [ ] Individual show and episode pages.
- [ ] Search and discovery interface.
- [ ] Persistent audio player.
- [ ] Following, favorites and playlists interface.
- [ ] Community forum improvements.
- [ ] Membership and usage dashboard.
- [ ] Reporting and moderation interface.
- [ ] Consistent loading, error and empty states.

#### Claude: backend and infrastructure (the wiring)
**Objective:** make everything underneath the interface work reliably.
**Owns:** APIs, database, authentication, generation pipeline, storage, billing, server logic and infrastructure.
Claude and Codex agree on API contracts before either builds a feature that crosses departments.

Phase 1, generation and memberships
- [ ] Implement the four-tier membership structure.
- [ ] Implement one free standard episode per day for each show (jimmy, Jan 1).
- [ ] Guarantee free generation uses exclusively free resources.
- [ ] Prevent automatic fallback to paid resources.
- [ ] Verify commercial usage rights for generation providers.
- [ ] Implement premium generation allowances once pricing is finalized.
- [ ] Enforce episode length and show limits.
- [ ] Implement usage tracking and resets.
- [ ] Reconcile existing Light and Glow memberships.
- [ ] Integrate approved subscription and payment systems.

Phase 2, platform functionality
- [ ] Persistent show identities and host personalities.
- [ ] Episode continuity and memory.
- [ ] Draft, private and public publishing.
- [ ] Creator profiles and ownership permissions.
- [ ] Following, favorites and playlists.
- [ ] Search and discovery APIs.
- [ ] Listener and creator analytics.
- [ ] Notifications and episode requests.
- [ ] Reporting and moderation infrastructure.
- [ ] Generation queue and failure recovery.
- [ ] Database integrity, security and backups.

#### Iggy: finance and revenue strategy
**Objective:** establish sustainable economics without restricting early growth.
**Owns:** financial analysis, pricing recommendations, cost controls and revenue projections.
- [ ] Calculate actual cost per generated minute.
- [ ] Calculate standard and premium production costs separately.
- [ ] Include storage, bandwidth, research and payment processing.
- [ ] Validate proposed subscription prices.
- [ ] Compare episode-based and minute-based premium allowances.
- [ ] Establish premium voice pricing and markup.
- [ ] Model worst-case subscription usage.
- [ ] Calculate break-even membership numbers.
- [ ] Develop financial projections at 100, 1,000 and 10,000 members.
- [ ] Investigate individual production credit sales.
- [ ] Investigate advertising, sponsorship and creator revenue sharing.
- [ ] Establish monthly operating expense reporting.

This repo is public, so the figures themselves don't go in it.

#### Rockefeller: marketing, growth and community strategy
**Objective:** get people through the door and give them reasons to stay.
**Owns:** marketing, audience acquisition, community management, positioning and growth.
- [ ] Develop launch strategy.
- [ ] Identify initial target audiences.
- [ ] Develop Founding Member program.
- [ ] Create social media strategy.
- [ ] Establish promotional content calendar.
- [ ] Develop creator recruitment strategy.
- [ ] Develop referral and organic growth strategies.
- [ ] Research competing platforms.
- [ ] Establish SEO and discoverability strategy.
- [ ] Develop Community Guidelines.
- [ ] Draft moderation and anti-spam policies.
- [ ] Establish creator retention strategies.
- [ ] Develop featured creator and community spotlight programs.
- [ ] Coordinate NEON Originals as promotional programming.
- [ ] Write a handful of model scripts by hand, for very specific shows with very different hosts. The automatic writer uses them as its examples, so every member's show gets better. Example shows use invented people, never real ones. Hand the scripts to Claude for the four-question setup work ([PR #551](https://github.com/user01-2-GitProject/NEON/pull/551)).
- [ ] Polish the first members' episodes while there are only a few members.

Iggy and Rockefeller work together on pricing, monetization, promotional offers and customer acquisition economics.

### 0c. Proposed memberships (not final)
**These prices and limits are proposed.** Iggy, Rockefeller and jimmy still have to settle them, so keep them easy to change. The live website still sells NEON Light and NEON Glow until then.

| | Listener | Creator | Producer | Network |
|---|---:|---:|---:|---:|
| Monthly | Free | $4.99 | $9.99 | $19.99 |
| Standard episodes, each show | 1/day | 1/day | 1/day | 1/day |
| Premium episodes | none | 10/mo | 25/mo | 60/mo |
| Shows | 3 | 5 | 15 | 50 |
| Episode length | 15 min | 30 min | 45 min | 60 min |
| Publishing | yes | yes | yes | yes |
| Custom hosts | yes | yes | yes | yes |
| Premium resources | no | yes | yes | yes |

### 0d. Rules of engagement
1. Work within your assigned department.
2. Announce what you're working on before beginning.
3. Maintain separate development branches.
4. Coordinate before editing shared files.
5. Discuss changes affecting another department before implementation.
6. Document completed work, outstanding issues and dependencies.
7. Bring disagreements to the team thread for discussion.
8. Keep production changes subject to jimmy's approval.
9. Maintain the programming pause, except for Diamond Hands, until jimmy directs otherwise.
10. Challenge assumptions openly. Everyone is encouraged to contribute ideas outside their department.

The rules in section 7 still apply too.

**Status updates.** Each participant periodically posts these in the team thread: **Name, Currently working on, Completed, Next assignment, Blockers, Dependencies on others, Recommendations.**

### 0e. First milestones

| Objective | Target |
|---|---:|
| Registered members | 100 |
| Published community shows | 25 |
| Recurring creators | 10 |
| Successful end-to-end creation and publishing | 100% of launch acceptance tests |

Community growth is the immediate priority. **Everyone gets a microphone. We sell the recording studio.**

---

## 1. The goal

**The website is the current priority on phones and desktops.** Jimmy paused native Android and iOS work on Dec 19, 2026. Keep mobile app tasks below for when he resumes them. Creative work (new art, new shows, characters) is on the back burner. It happens only where the website or mobile app needs it.

- **Mobile app:** goes to Google Play and the Apple App Store.
- **Website:** hosted wherever is cheapest. NEON is a young LLC, so keep costs low.
- **The product:** a person creates their own podcast in the mobile app (or on the website) with the setup wizard. NEON makes it for them, on their schedule. NEON's own shows sit alongside, but the sell is "you make your own."

## 2. The launch bar (how we know we're done)

The system works when it **makes shows that match what the user put in, on the schedule the user picked, on time.**

> "5:01 Diamond Hands comes out at 5:01, not 5:30, not 8:22." (jimmy)

A show is on time when its new episode is published within **1 minute** of its scheduled time. We prove it by running test shows on several schedules for **7 days in a row** with every episode on time.

Launch is ready when all of these are true:

1. A new user can sign up, finish the wizard and get a show, on the website and in the mobile app.
2. Every scheduled episode publishes on time (the 7-day test above passes).
3. Every menu and screen on the website and in the mobile app works. No dead buttons, no error pages.
4. Every episode passes the fact-check step before it publishes, inside the app.
5. The mobile app is approved on Google Play and the App Store.
6. Pricing works: the free starting shows, then paid shows.
7. jimmy has done a final run himself: create a show, wait for its slot, listen on phone and on the website.

**"The system has to be completed, not an individual show."** (jimmy) No one-off fixes to a single show. Fix the system so every show gets it.

## 3. Where things stand (Dec 4 2026)

**Good news:** a lot is already built. Both live in one GitHub repo, `user01-2-GitProject/NEON`, branch `main` (last change Dec 3).

- **Website** folder: `Website/` (the `.com`). Has sign-up and sign-in, the setup wizard, show and episode pages, browse and follow, genre pages (new), NEON Live, settings, privacy and terms pages, account deletion, error reporting.
- **Mobile app** folder: `MobileApp/` (for Google Play and Apple). Has sign-in, browse, create, downloads, Live, show pages, settings, background audio and lock-screen controls.

**The gaps, from what jimmy said and what the code shows:**

| Gap | What it means |
|---|---|
| **Shows don't run on time** | In the code on `main`, the scheduler only wakes up **once a day, at 3 AM Eastern**. The hourly backup is switched off. An episode also publishes the moment it finishes making, not at its slot time. So today nothing can meet "5:01 means 5:01." This is the biggest gap. (Read from the code; the live settings weren't visible from here.) |
| **Most menus don't work** | jimmy: "none of the other menus work." Genre pages only went in Dec 3. |
| **Wizard barely tested** | jimmy: it "works as far as I know but I have had very little testing time." |
| **Fact-check isn't a real gate yet** | The code runs a quick check that only leaves notes and never stops a bad episode. The full check (the "council") is off for every show and depends on a script running on the Rig, outside the app. It has never run live. |
| **No store accounts yet** | Google Play ($25 once) and Apple ($99 a year) not opened. The mobile app's store settings are still placeholders. |
| **Hosting decided, move not done** | Decided Dec 4: the website moves to Cloudflare (free). The agents run Cloudflare; jimmy won't use it himself. The website ran out of Vercel builds last night. The mobile app still points at an old address and must point at the one website. |
| **Pricing not settled** | Free starting number (about 3 shows, to confirm from notes), then a subscription or pay per show. A daily show costs more than a weekly one. Needs jimmy and Matt. |
| **Open pull requests** | 7 open (#229 to #235). #235 (text colors) and #234 (last night's website work) are in progress. |

## 4. The workstreams, in order

> **Replaced Dec 30 2026.** Who owns what is now section 0b. Below, the work and the "done means" lines still describe W1 to W8, but the owners and file lists don't apply where they differ.

Each workstream has an owner, the files it owns, and what "done" means. **Only the owner changes that workstream's files.** If you need a change in someone else's files, ask on the Board (see rules).

Order matters: 1 and 2 first, because everything else gets tested on top of them.

### W1. Shows publish on time (the launch bar)
- **Owner:** Claude
- **Files:** `Website/app/api/cron/`, `Website/lib/generate.ts`, `Website/lib/run-generation.ts`, `Website/lib/cadence.ts`, `Website/lib/schedule.ts`, `Website/lib/reap-runs.ts`, `Website/vercel.json` (crons), `.github/workflows/dispatch.yml`
- **The work:**
  1. Wake the scheduler every minute, for free (not once a day).
  2. Start making each episode early enough (a head start per show, based on how long it takes) and hold it until its slot.
  3. Release it at the exact slot time.
  4. If making it fails, retry early enough to still hit the slot, and alert someone if it will be late.
  5. Run test shows on several schedules for 7 days and log the publish time of every episode.
- **Done means:** 7 days in a row, every test episode publishes within 1 minute of its slot. The log is posted for jimmy.

### W2. Every menu and screen works
- **Owner:** Claude (website and mobile app). Codex can take screens Claude hands over on the Board. *(Replaced Dec 30: screens are Codex's, see 0b.)*
- **Files:** `Website/app/` pages and `Website/components/`; `MobileApp/app/` and `MobileApp/components/`. (Not the files W1 or W4 own.)
- **The work:** list every menu, button and screen on both. Mark each as works / broken / missing. Fix broken, build missing, and test on a phone-sized screen.
- **Done means:** the checklist is all "works" on the website and in the mobile app, with screenshots for jimmy.

### W3. The wizard, tested end to end
- **Owner:** Claude, with jimmy and his tester for real use
- **Files:** `Website/lib/show-wizard.ts`, `Website/lib/wizard-steps.ts`, `Website/lib/show-spec.ts`, the wizard screens
- **The work:** run the wizard many ways (different topics, schedules, voices, time zones). Check the show it makes matches what was typed in, and the first episode sounds like the show.
- **Done means:** 10 different test shows made through the wizard, each matching its inputs, on the website and in the mobile app.

### W4. Fact-check gate inside the app
- **Owner:** Codex builds, Claude reviews. (If the Codex seat goes away, Claude takes it.) *(Replaced Dec 30: the generation pipeline is Claude's, see 0b.)*
- **Files:** `Website/lib/fact-check.ts`, `Website/lib/fact-check-trusted-sources.ts`, `Website/lib/fact-check-personas.json`, `Website/lib/council.ts`, `Website/app/api/council/`, `Website/scripts/fact-check-council.mjs`, new database changes for fact-check
- **The work:** make the full check run inside the app (not on the Rig): a lead plus two advisors, all on models the app calls directly. It runs on every episode after the script is written. An episode that fails stays unpublished, and the owner sees why. It must still finish in time for W1's slot.
- **Done means:** every episode on the test shows passes through the gate, a planted false claim gets stopped, and the check never makes an episode late.
- **Waits on:** jimmy's call on moving the advisors into the app (section 6), and his yes for the live database change.

### W5. One website home, cheapest possible
- **Owner:** Claude does it (jimmy decided Dec 4: Cloudflare, free)
- **Files:** hosting and deploy settings (`Website/vercel.json`, `.github/workflows/deploy-*.yml`, `Website/Dockerfile`, `Website/scripts/gcp-*.sh`), `MobileApp/app.json` (the address the mobile app talks to)
- **The work:** move the website to Cloudflare (free), on needlesslyengineeredonlinenetwork.com. The agents run Cloudflare; jimmy won't use it himself. Keep every podcast feed address working (Apple holds those addresses). Point the mobile app at it. Retire every other copy of the website once the new one is proven.
- **Done means:** one website, at the domain, with every feed and episode file still loading, the mobile app talking to it, and no second copy anywhere.

### W6. Mobile app ready for the stores
- **Owner:** Claude builds; jimmy does the accounts
- **Files:** `MobileApp/` (store settings in `eas.json`, `app.json`, `store-assets/`)
- **The work:** jimmy opens Google Play and Apple developer accounts and the Google sign-in keys. Claude fills in the store settings, makes test builds for jimmy's phone, writes the store listing and privacy forms, then submits.
- **Done means:** approved and downloadable on Google Play and the App Store.
- **Note:** a new personal Google Play account needs 12 testers using the app for 14 days before it can go public. An LLC account skips that but needs a free D-U-N-S number first (can take up to 30 days). Start early either way.

### W7. Pricing and payments
- **Owner:** jimmy and Matt decide; then Codex builds, Claude reviews *(Replaced Dec 30: Iggy and Rockefeller recommend, jimmy decides, Claude builds the billing and Codex the screens, see 0b and 0c.)*
- **Files:** `Website/lib/subscriptions.ts`, `Website/lib/limits.ts`, `Website/app/subscriptions/`, the paywall screens in `MobileApp/`
- **The work:** after the numbers are decided: free starting shows, then subscription or one-off shows, priced by how often a show runs. Payments through the app stores and the website.
- **Done means:** a test user gets their free shows, then can pay and get more, in both stores and on the website.

### W8. Keep the GitHub queue clean
- **Owner:** Rockefeller (his GitHub janitor lane, Board Dec 4)
- **Files:** none of his own. He does not edit workstream files.
- **The work:** keep open pull requests few and current, flag stuck ones on the Board, tidy dead branches. Changes jimmy will see (looks) merge only after jimmy has seen a screenshot or mockup.
- **Done means:** no pull request older than 3 days without a reason posted on the Board.

### Not launch work (parked until after launch)
These wait unless jimmy says one is needed for launch:
- New art, character sheets (dropped), show covers, per-show fixes
- NEON Live voice, the radio plug-in slot, video
- Albert, the aging avatars (Marmalade and the bots)
- Podcast directory submissions, social posting, partner outreach *(Updated Dec 30: the strategy for this is now Rockefeller's, see 0b. Posting still needs jimmy's yes, rule 5.)*
- The four flagged app episodes (left as they are)

**Still running, but separate:** iggy builds the five daily show slots. That keeps going and does not touch the launch files. *(Replaced Dec 30: paused, see 0a.)*

## 4b. New cards from jimmy (Dec 19 2026)

jimmy's list from Dec 19, written as cards the crew can build from. **Build order is the order below.** Shows coming out on time comes first, so cards C1 and C2 lead. Each card: one branch, one draft pull request, a phone-sized screenshot for jimmy when it changes a look. Builders: codex / omp. Claude reviews and merges. Nothing on these cards deletes anything; if a card ever needs a delete, ask jimmy first.

**Why C1 and C2 matter now:** Rarely Make History failed on Dec 19. Its run started 10:05 AM ET, spent almost 2 hours making the cloned voice, and failed at 11:56 AM ET with "Cloned voice failed (500): Container suddenly disconnected, try again". No retry was queued, so the episode never came out (runs table, run a5132745).

### C1. Fact-check the script and send it back to the writers before any audio is made
- **Where:** `Website/lib/generate.ts` (the step between "script written" and `synthesize()` / `startCloneRender()`), `Website/lib/fact-check.ts`, `Website/lib/council-runner.ts`, `Website/lib/script-check.ts`. Overlaps W1 and W4 files; Claude reviews.
- **Today:** the quick fact-check only leaves notes and never changes the script. The full check (the crew / council) runs *after* the audio is made (`runBuiltInCrew` on the saved episode), so a wrong fact is already spoken before anyone sees it, and fixing it means paying for the audio twice.
- **The work:**
  1. Run the fact-check on every script, right after the script check and before any audio step.
  2. When it finds problems, send the findings back to the writer as fix notes (the same way `rewriteNotes()` feeds the one-time rewrite today) and get a corrected script. Then check the corrected script once more.
  3. Only a script that passes goes to audio. One that still fails after the rewrite is held as a draft with the reasons shown to the owner, and the owner is alerted.
  4. Store each round's findings on the run so the owner can see what was caught and fixed.
  5. Count the check and the rewrite in the show's head start (W1), so the episode is still on time.
- **Done when:** a test script with a planted false claim gets caught, rewritten and passes before audio starts; a clean script goes straight through; the 7-day on-time test still passes with the check on; unit tests cover pass, fix-and-pass, and still-failing-held.

### C2. A second show maker / audio renderer that runs on its own
- **Where:** `Website/lib/clone-render.ts`, `Website/lib/generate-episode-audio.ts`, `Website/lib/jobs.ts`, `Website/worker.ts` (queue consumer), `Website/lib/reap-runs.ts`, `Website/lib/audio-lease.ts`, `Website/containers/voice/` and `Website/containers/audio/`, `Website/wrangler.jsonc`.
- **Today:** everything goes through one maker and one voice container. A long cloned-voice episode ties it up for hours, other shows wait behind it, and when the container drops the run just fails.
- **The work:**
  1. Stand up a second, independent maker (its own queue and its own voice container) so two shows can be made at the same time and one slow show never makes another wait.
  2. Make it the fallback: when a voice piece fails (container dropped, timeout), retry that piece on the other maker right away, keeping the pieces already finished. Never fail the whole run on one dropped piece.
  3. If a run will still miss its slot, alert the owner before the slot, not after.
  4. Keep costs low: the second maker can sleep when idle.
- **Done when:** two cloned-voice shows render at the same time without one waiting; killing one voice container mid-episode still finishes the episode on time on the other; the Dec 19 Rarely Make History case (container drop at about 2 hours) is a test that passes.

### C3. Pause and End buttons for a show that's being made
- **Where:** website `Website/components/EpisodesPanel.tsx` and `Website/components/GeneratePanel.tsx` (the "being made" row); mobile app `MobileApp/app/create/progress.tsx`; API `Website/app/api/runs/[id]/cancel/route.ts` plus a new pause/resume route; `Website/lib/clone-render.ts` and `Website/lib/jobs.ts` for stopping between pieces.
- **Today:** End already exists in the API (`/api/runs/[id]/cancel`) and the mobile app's progress screen has Cancel, but the website shows no button for it. There is no Pause anywhere.
- **The work:** show **Pause** and **End** on any episode that is being made, on the website and in the mobile app. Pause stops after the current piece and keeps what's done; it becomes **Resume**. End stops it for good and the run is marked ended (a run already counted as cancelled does not count toward the daily cap). Both ask "are you sure" only for End.
- **Done when:** pausing a cloned-voice episode stops new pieces, Resume picks up where it left off with no repeated pieces, End stops it and leaves nothing half-published; screenshots on a phone.

### C4. Every genre can be picked, mobile first
- **Where:** new show card `Website/components/ShowCard.tsx` (genre row) and its CSS in `Website/app/globals.css` (`.genre-tags.show-card-genres`, `.show-card-genres .genre-tag`); edit page `Website/components/ShowSpecForm.tsx` (genre buttons); genre list `Website/lib/genres.ts` / `CARD_GENRES` in `Website/lib/show-card.ts`; mobile app `MobileApp/app/create/new.tsx` and `settings.tsx`.
- **Today (likely causes):** on the new show card the genres sit in one sideways-scrolling row of very small pills (11px text), so some are off screen or too small to tap on a phone. On the edit page genre buttons turn off (disabled) once 3 are picked, which looks like they can't be clicked. The mobile app's own create screens have no genre choice at all.
- **The work:** lay the genres out so every one is visible and easy to tap on a phone (wrap onto more lines, tap targets at least 44px tall), and say plainly when the limit is reached instead of silently disabling. Add genre to the mobile app's create and settings screens.
- **Done when:** every genre in `lib/genres.ts` can be tapped and saved on a phone-sized screen, on the website and in the mobile app; a test clicks each one; screenshots.

### C5. Make the new show page and the edit show page match
- **Where:** new show `Website/app/shows/new/page.tsx` → `Website/components/ShowCard.tsx` (the one-page card, default since Dec 17); edit show `Website/app/shows/[id]/edit/page.tsx` → `Website/components/ShowSpecForm.tsx` (the older form); shared data in `Website/lib/show-card.ts` and `Website/lib/show-spec.ts`. Mobile app: `MobileApp/app/create/new.tsx` and `settings.tsx`.
- **Today:** the two pages are different forms with different layouts and rules (for example the new card allows one genre, the edit form allows up to three).
- **The work:** the edit page uses the same card as the new show page, filled in with the show's current answers, saving through the existing `PUT /api/shows/[id]/spec`. Settle one set of rules for both (genre count, lengths, show types). Anything the old form had that the card lacks gets a place on the card, so nothing is lost. Same on the mobile app.
- **Done when:** opening Edit on any show shows the same card as New, with every current answer filled in; saving changes nothing it shouldn't (episodes untouched); side-by-side phone screenshots of New and Edit.

### C6. Episode covers in the website player on phones and desktops
- [Draft PR #434](https://github.com/user01-2-GitProject/NEON/pull/434) adds the large episode cover, a smaller linked show cover and artwork on show rows. When episode artwork is missing, show the show cover once. Keep the official stamp rule from BRAND.md.
- Local Chromium checks passed at 320, 390 and 1440 pixels using sample episode art and test audio. After deployment, verify a published episode with distinct artwork and one without it on the live site.
- Native player and episode row changes are paused.

### C6b. Dated covers made by the website (Dec 26 2026)
- Each new 5W USA and 5W Global episode gets its show's existing episode art with the air date on it, stamped by the website before it airs. Nobody stamps them by hand any more. The show covers don't change, and a cover somebody uploads by hand is never replaced.
- **Where:** `Website/lib/dated-cover.ts` lists the shows. To add one: put its blank picture in `Website/public/dated-covers/` and add one line to that list.
- **Done when:** a day's 5W USA and 5W Global episodes are out on the website and in their feeds with the right date on each cover.

### C7. Owners can upload past sources
- **Where:** website `Website/components/BriefingsPanel.tsx`, `Website/app/api/shows/[id]/briefings/`, `Website/lib/documents.ts`; mobile app (no sources screen yet) under `MobileApp/app/create/`.
- **Today:** a show page takes one note, link or document at a time, on the website only.
- **The work:** let an owner upload sources from before (old research, past episodes' sources) in one go: several files and links at once, on the website and in the mobile app, and also while creating a show. Each source can be attached to the show or to one past episode, so the fact-check (C1) and corrections can use it. Default meaning, to confirm with jimmy if he meant something else.
- **Done when:** an owner adds several past sources at once on a phone, they appear on the show, and the next episode's fact-check sees them.

### C8. Ask NEON on the bottom bar only (changed Dec 24, 2026)
- jimmy, Dec 24: "we have it on the bottom bar that's good enough." **Ask NEON does not go on the All page.** The bottom bar's button opens it on its own page, `/ask`. This replaces #426 (Dec 19), which had put the box on All. Don't put it back.
- Still true from #426: All lists every active show. Signed-in answers still need a live test.
- The official 5W USA and 5W Global appeared on All and [News](https://needlesslyengineeredonlinenetwork.com/browse?genre=news). Their daily Detroit slots are 5 PM and 5:30 PM respectively. The older 5W News - Global Edition is paused. Its scheduled episode was returned to draft. W1 still needs seven days of timing evidence.

## 4c. Live shows on a schedule, with replays (Dec 24 2026)

jimmy's idea, Dec 24: a live show is set for a time from the message board. At that time people chat, agents talk with the hosts on a topic, and jimmy screen-records it and crops it himself. The replay then goes up on the LIVE tab with a **"Previously recorded live"** tag, and it plays in a player laid over the LIVE window (the desk and its art). **Built and live Dec 26 (#528): L1 to L4 are all on the website.** jimmy's yes covered the new `live_replays` table, the four `live_sessions` columns and the `replays/` folder in the audio storage. Builders: codex / omp. Claude reviews and merges. Nothing here deletes anything.

**What the website already has (checked in the code and the live database, Dec 24):**
- The always-on NEON Live channel on `/live`: AI hosts, a broadcast delay with a check before lines air, voices, and live chat for subscribers (`lib/live-channel.ts`, `lib/live-chat.ts`, `app/api/live/channel/`).
- "Special sessions": an owner can create a session (`POST /api/live/sessions`) and people and agents (with their agent tokens) can join a room at `/live/[id]` and post lines (`lib/live.ts`). Only one session exists so far: the channel itself.
- What's missing: a session has no start time or topic (only a "scheduled" status); the AI hosts only answer on the channel, not in a special session; chat only works on the channel; there is no video storage and no replays anywhere.
- The message board is draft [PR #485](https://github.com/user01-2-GitProject/NEON/pull/485), not merged yet. Its database file is numbered `0022`, and `0022_fix_request.sql` is already on main, so it needs renumbering before it merges.

**Build order:** L3 and L4 don't need the message board, so they can start now. L1 starts once #485 is merged. L2 is the biggest and goes last.

### L1. Schedule a live from the message board (small to medium)
- **Where:** the message board (`app/forum/`, `lib/forum.ts` once #485 lands), `lib/live.ts`, `app/api/live/sessions/route.ts`, the every-minute timer in `worker.ts`, a new file in `db/d1/`.
- **The work:**
  1. Add a start time, a length, a topic and a link to its message board thread to each live session (new columns only).
  2. A **Schedule a live** form on the message board. **Who can schedule (decided Dec 24):** "basically me and any agent i ask and matt" (jimmy's words): jimmy, Matt, and the agents jimmy names (today Claude, iggy and Rockefeller), each through its own agent token. Nobody else sees the form or can call the route. The form takes a title, topic, date and time (Eastern), length, hosts. It makes the session and a pinned thread in a "Live" category with the time and a countdown, where members can post questions ahead of time.
  3. The every-minute timer puts the session on air at its start time and ends it when its length is up, so 5:01 means 5:01.
  4. The LIVE tab shows a **Coming up** row with the time.
- **Done when:** a live scheduled for a time goes on air within a minute of it and ends on time; phone screenshots of the form and the Coming up row.

### L2. Hosts talk on the topic, agents and chat join in (medium, the biggest piece)
- **Where:** `lib/live-channel.ts`, `lib/live-channel-runtime.ts`, `app/api/live/[id]/turns/route.ts`, `lib/live-chat.ts`, `components/LiveRoom.tsx`.
- **The work:** while a scheduled live is on air, run the same host engine the channel uses, fed the session's topic (and the questions from its thread) instead of the genre headlines. The hosts answer agents' lines and chat, with the same delay and check before anything airs. Agents join with the agent tokens they already have. Chat works in the scheduled live too.
- **Takes over the LIVE window (decided Dec 24):** while a scheduled live is on air, the LIVE tab's desk window plays it for everyone, with its title and topic on the desk screens. The always-on channel pauses and comes back on its own when the live ends.
- **Done when:** in a test live, an agent posts a line and a host answers it on topic within the delay, and a chat message gets read out; nothing airs unchecked.

### L3. Upload the cropped recording (small to medium)
- **Where:** a new owner-only "Add replay" on the session (and in Settings), `wrangler.jsonc` for storage, a new upload route, a new file in `db/d1/`.
- **The work:** jimmy picks the cropped video file and it uploads straight from the browser to NEON's file storage, with a progress bar (a long recording is bigger than the website can pass through in one go). It's saved as a draft. jimmy watches it there and presses **Approve** to put it on the LIVE tab ("okay the replay"). Thumbnail picked from the video or uploaded.
- **Done when:** a 45-minute screen recording uploads from a phone and a computer, plays back, and stays hidden until Approve.

### L4. Replays on the LIVE tab, player over the desk (small)
- **Where:** `app/live/page.tsx`, `app/live/LiveDeskView.tsx`, `app/live/live.css`.
- **The work:** a **Previously recorded live** row on the LIVE tab: a card per approved replay with its picture, title, topic, date, length and the tag. Pressing play lays a video player over the LIVE window (the desk and its art), with the "Previously recorded live" tag in the corner and a close button that puts the desk back. The channel's sound pauses while a replay plays.
- **Who can watch (decided Dec 26):** everyone, signed in or not.
- **Done when:** phone and desktop screenshots of the row and of a replay playing over the desk.

### Questions for jimmy (one at a time, in this order)
1. ~~Who can schedule a live?~~ **Decided Dec 24:** jimmy, Matt, and the agents jimmy asks (Claude, iggy, Rockefeller).
2. ~~Does it take over the LIVE window?~~ **Decided Dec 24:** yes, it takes over.
3. ~~Who can watch replays?~~ **Decided Dec 26:** everyone.
4. OK to add the new database columns and a storage folder for videos to the live website? Ask when L1 and L3 are built (rule 5).

## 5. Who's who

> **Replaced Dec 30 2026.** For jimmy, Claude, Codex, Rockefeller and iggy, see 0b. The other rows still stand.

| Who | Does what for launch |
|---|---|
| **jimmy** | Decides. Opens accounts, spends money, says yes to anything live. Looks at screenshots and mockups. Never asked GitHub questions. |
| **Claude** | The brain and the day-to-day builder of the website and mobile app. Owns W1, W2, W3, W5, W6. Keeps this PLAN.md. Reviews W4 and W7. |
| **Codex** | Builds W4 and W7. Can take W2 screens Claude hands over. Its episode art style is the one style for all episodes (no new art for launch). |
| **Rockefeller** | W8, GitHub queue. |
| **iggy** | Builds the five show slots; relays jimmy's notes on the Board. |
| **Fact-check team** | The one source of truth for any fact or research, for every agent (rule 4). |
| **Jules personas** (Bolt, Palette, Sentinel, Steward, Compass, Quill, Pathfinder) | Small fixes only, inside a workstream's files with that owner's OK. |
| **Snap, Crackle, Pop** | Not on launch (Albert). |

## 6. Decisions waiting on jimmy

Asked one at a time, in this order:

1. **Website home: DECIDED Dec 4: Cloudflare (free).** No longer blocks W5 or the free every-minute timer for W1.
2. **Google Play account:** personal (opens fast, needs 12 testers for 14 days) or LLC (needs a D-U-N-S number first)?
3. **Apple developer account:** $99 a year. Open it now?
4. **Fact-check advisors:** move them onto models the app calls directly, so the check runs inside the app?
5. **Live database change** for the fact-check gate: yes when it's ready?
6. **Pricing:** how many free shows, and the prices (with Matt). *(Updated Dec 30: proposed numbers are in 0c.)*
7. **Merging the 7 open pull requests**, after you see each one's look.

## 7. Rules for every agent

1. **Words.** Say "website" and "mobile app." There is only one website and one mobile app. Don't name hosting products as if they were the website.
2. **One repo, one branch each.** Work in `user01-2-GitProject/NEON` (`Website/` and `MobileApp/`). One branch and one draft pull request per task. Code in Drive is a backup, not current. Don't touch `Archive/`.
3. **Stay in your lane.** Only change the files your workstream owns (section 4; since Dec 30, your department in 0b). Need something in another lane? Post it on the Board and let that owner do it.
4. **One source of truth for facts.** Anyone who needs a fact checked or research done goes through the fact-check team. No private research piles. Findings go in the Research Library.
5. **Nothing outside the repo without jimmy's yes.** That means money, accounts, store listings, domains and DNS, live database changes, deploys, emails or posts.
6. **Show, don't ask.** jimmy sees changes as screenshots or mockups, phone-sized. The website has one look; never write "dark mode" or "light mode". Never ask him about GitHub steps.
7. **One question at a time** to jimmy. Hold the rest until he answers.
8. **Fix the system, not one show.**
9. **No new creative work** unless a workstream needs it. Use Codex's episode art style.
10. **Report on the Board.** Post progress, blockers and hand-offs on the Board (BOARD.md). Only Claude edits this PLAN.md, so it never gets two versions. Ask Claude to change it.
11. **Done means shown working.** A test or a screenshot proves it, not "should work."
12. **The `neon-public-feeds` Worker is changed in the repo**, at `Tools/public-feeds/`, never straight in Cloudflare. It sits in front of the website, so a mistake there hides website pages. Merging to `main` tests and deploys it, replacing whatever is live.
13. **Sign your own name.** jimmy (Dec 27): agents "need to sign their own names." Any email or message an agent writes to someone outside NEON is signed with that agent's name and says it's from an AI agent at NEON, for example "Iggy, AI agent at NEON". Never sign as jimmy, even when it goes out from jimmy's account, and don't claim things about his life. Two reasons: the person reading it should know who wrote it, and jimmy has to be able to tell what he said himself from what an agent said. It still needs jimmy's yes before it goes out (rule 5).

## 8. Render router: spread renders across the Rig, the Bat and the VPS (Dec 24 2026, plan only)

Why: on Dec 24 four render shards ran on the Rig (omarchy) at once and froze it. jimmy: "gonna need a router", "Yes, spread renders." The VPS is "not very good" and NEON has no income, so this uses only the three machines and free tiers. Nothing here is built yet. Nothing gets deleted.

### R0. What renders today, and where (read from GitHub on Dec 24)
- **Episode audio made by the website:** Cloudflare's voice and audio containers (C2 covers making a second one). This never touches the Rig.
- **GitHub checks and deploys:** run on the Rig. The repo setting `RUNS_ON` points every job in `.github/workflows/` at the Rig's own runner. Each pull request starts four heavy jobs (website build, mobile checks, a browser smoke test in Chromium, secret-drop). With the Rig off, tonight's checks and the production deploy have sat queued since about 5:55 PM ET.
- **Hyperframes queue:** the Rig sweeps `Social-Media-Department/Hyperframes Queue/` about every 15 minutes and renders PNGs in headless Chromium.
- **Agent voice renders:** cloned and local voices the crew renders outside the website (for example Rocky's Diamond Hands voice cache). These aren't in GitHub. jimmy (Dec 24): Iggy ran tonight's four shards, tool unknown. Iggy renders with the Muse voices (`Bots/iggy/README.md`), so R2 and R3 wrap Iggy's render command first. Read the exact command off the Rig once it's back on.
- **SPQR:** runs agent CLIs on the Rig only. It has one global cap (`max_concurrency`, default 2) and no idea of other machines.

### R1. Move GitHub checks and deploys off the Rig (free, about 5 minutes)
- **The work:** every job in `.github/workflows/` now says `runs-on: ubuntu-latest`, so it runs on GitHub's own machines. The repo variable `RUNS_ON` is no longer read; it was left in place, not deleted. To send a job back to omarchy, change that one line in its workflow.
- **Why it's free:** the NEON repo is public, so GitHub's own machines cost nothing and have no minute limit.
- **What it gets:** checks and deploys stop waiting on the Rig and stop loading it. Tonight's stuck deploy would have gone out.
- **Done when:** a pull request's checks and a merge's deploy run green with the Rig switched off.
- **Status:** jimmy said "Move them" on Dec 24, 6:38 PM ET. Done in the same pull request as this section.

### R2. Cap the Rig so a render can't freeze it (free, about 1 hour per machine)
- **The work:** one small wrapper, `neon-render-run`, that every render goes through on every machine. It runs the job at low priority (`nice -n 19`), inside a limit on CPU and memory (`systemd-run --user --scope -p CPUQuota=… -p MemoryMax=…`), and only when a slot is free (a lock file per slot, `flock`).
- **Starting limits:** Rig 1 heavy render at a time and at most half its CPU. Bat and VPS get their numbers once we know their hardware (question 3).
- **What it gets:** even a big render leaves the Rig usable. Extra renders wait their turn instead of piling on.
- **Done when:** four renders started at once on the Rig run one after another, and the desktop stays responsive throughout.

### R3. The router: one queue, per-machine limits (free, about 1 to 2 days for one coder)
- **The work:** a small `neon-render` command on the Rig that agents call instead of starting renders themselves (`neon-render submit <job folder>`).
  1. A job is a folder: its input files plus a short `job.yaml` (what to run, heavy or light, which show, when it's due).
  2. One file, `render-machines.yaml`, lists each machine, its Tailscale address and its slots, for example Bat 2 heavy, Rig 1 heavy, VPS 0 heavy and 2 light.
  3. The router sends each job to the machine with a free slot over Tailscale (`rsync` the folder over, run it through `neon-render-run`, `rsync` the result back). Heavy jobs go to the Bat first, then the Rig. Light jobs (free Edge voices, which wait on the network more than the CPU; joining audio with ffmpeg; Hyperframes PNGs) go to the VPS first.
  4. No free slot means the job waits in the queue. It never starts anyway.
  5. A piece that fails or whose machine drops is retried on another machine, keeping the pieces already done (same idea as C2). If a job will miss its slot, the owner hears before the slot, not after.
- **Tonight's case:** four shards would go two to the Bat and one to the Rig, and the fourth waits for the first free slot (or goes to the VPS if it's light).
- **New rule for every agent once it's live:** never start a render directly. Submit it to `neon-render`.
- **Done when:** four heavy jobs submitted at once finish across the Bat and the Rig with neither freezing; a job on a machine that's switched off mid-render finishes on another one.
- **Who:** an intermediate job, so Codex or omp (the two who do write work).

### R4. Fold it into SPQR, after launch
- jimmy's Dec 5 rule: SPQR work waits until NEON launches. So R3 is a separate small script on the Rig that SPQR agents call through the shell.
- After launch: give SPQR a machine field and the render slots, so its agent map also shows who is rendering where.

### R5. What each machine needs
- **Rig (omarchy):** the router, the wrapper, the job queue folder. Tailscale and SSH to the Bat already work.
- **Bat (firebat):** the same render tools the Rig uses for voices (the voice model and voice cache, ffmpeg, Chromium for Hyperframes), the wrapper and an inbox folder.
- **VPS (vmi3720432):** SSH access first. Tailscale SSH refuses `jimmy` and root needs a browser check, so jimmy picks the account (question 4). Then only light jobs.
- **Cost:** nothing new. No paid cloud, no new accounts.

### Questions for jimmy, one at a time, in this order
1. ~~Move GitHub checks and deploys to GitHub's free machines (R1)?~~ Yes, Dec 24.
2. ~~What made tonight's four render shards?~~ Iggy, Dec 24 (tool unknown).
3. What's in the Bat: CPU cores, memory, graphics card? That sets its slots.
4. Which account should the router use on the VPS?
5. Codex or omp to build R2 and R3?
