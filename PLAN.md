# NEON PLAN.md: the one plan every agent works from

Plan of record for launching the NEON website and mobile app.
Written by Claude for jimmy, Dec 4 2026. jimmy decides; this file just keeps everyone on the same page.

Older plans (Website/docs/LAUNCH-PLAN.md, Website/docs/PATH-TO-LAUNCH.md, Website/docs/PLAN.md, the Nov 23 PLAN.md in Drive) are background reading only. Where they disagree with this file, this file wins.

---

## 1. The goal

**Launch the website and the mobile app as soon as possible.** Creative work (new art, new shows, characters) is on the back burner. It happens only where the website or mobile app needs it.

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
- **Owner:** Claude (website and mobile app). Codex can take screens Claude hands over on the Board.
- **Files:** `Website/app/` pages and `Website/components/`; `MobileApp/app/` and `MobileApp/components/`. (Not the files W1 or W4 own.)
- **The work:** list every menu, button and screen on both. Mark each as works / broken / missing. Fix broken, build missing, and test on a phone-sized screen in dark mode.
- **Done means:** the checklist is all "works" on the website and in the mobile app, with screenshots for jimmy.

### W3. The wizard, tested end to end
- **Owner:** Claude, with jimmy and his tester for real use
- **Files:** `Website/lib/show-wizard.ts`, `Website/lib/wizard-steps.ts`, `Website/lib/show-spec.ts`, the wizard screens
- **The work:** run the wizard many ways (different topics, schedules, voices, time zones). Check the show it makes matches what was typed in, and the first episode sounds like the show.
- **Done means:** 10 different test shows made through the wizard, each matching its inputs, on the website and in the mobile app.

### W4. Fact-check gate inside the app
- **Owner:** Codex builds, Claude reviews. (If the Codex seat goes away, Claude takes it.)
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
- **Owner:** jimmy and Matt decide; then Codex builds, Claude reviews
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
- Podcast directory submissions, social posting, partner outreach
- The four flagged app episodes (left as they are)

**Still running, but separate:** iggy builds the five daily show slots. That keeps going and does not touch the launch files.

## 5. Who's who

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
6. **Pricing:** how many free shows, and the prices (with Matt).
7. **Merging the 7 open pull requests**, after you see each one's look.

## 7. Rules for every agent

1. **Words.** Say "website" and "mobile app." There is only one website and one mobile app. Don't name hosting products as if they were the website.
2. **One repo, one branch each.** Work in `user01-2-GitProject/NEON` (`Website/` and `MobileApp/`). One branch and one draft pull request per task. Code in Drive is a backup, not current. Don't touch `Archive/`.
3. **Stay in your lane.** Only change the files your workstream owns (section 4). Need something in another lane? Post it on the Board and let that owner do it.
4. **One source of truth for facts.** Anyone who needs a fact checked or research done goes through the fact-check team. No private research piles. Findings go in the Research Library.
5. **Nothing outside the repo without jimmy's yes.** That means money, accounts, store listings, domains and DNS, live database changes, deploys, emails or posts.
6. **Show, don't ask.** jimmy sees changes as screenshots or mockups, phone-sized, **dark mode first**. Never ask him about GitHub steps.
7. **One question at a time** to jimmy. Hold the rest until he answers.
8. **Fix the system, not one show.**
9. **No new creative work** unless a workstream needs it. Use Codex's episode art style.
10. **Report on the Board.** Post progress, blockers and hand-offs on the Board (BOARD.md). Only Claude edits this PLAN.md, so it never gets two versions. Ask Claude to change it.
11. **Done means shown working.** A test or a screenshot proves it, not "should work."
