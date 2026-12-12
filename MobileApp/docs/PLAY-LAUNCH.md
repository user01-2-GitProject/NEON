# Google Play launch runbook (NEON Android)

Everything that has to happen outside the code to get NEON onto Google Play, in order.
Store text, data safety answers and content rating answers are in
`Website/docs/launch-metadata.md`. Steps marked **(you)** need jimmy's accounts.

## 1. Build the release bundle (on the build computer, `~/neon`)

Needs JDK 17+ and the Android SDK (already set up for the emulator).

```bash
cd ~/neon/MobileApp
bash scripts/make-upload-key.sh     # once: makes ~/.neon-keys/neon-upload.jks + ~/.gradle/gradle.properties lines
npm ci
npm run android:release             # prebuild + ./gradlew bundleRelease
# -> android/app/build/outputs/bundle/release/app-release.aab
```

- Back up `~/.neon-keys/` and the four `NEON_UPLOAD_*` lines (password manager). If the upload
  key is ever lost, Play support can reset it; the app-signing key stays with Google.
- Every new upload needs a higher `expo.android.versionCode` in `app.json` (bump by 1).
- The release build keeps **Preview the app without signing in** (`EXPO_PUBLIC_PREVIEW_MODE=1`)
  so Play reviewers and new users can look around without an account.
- No EAS account needed. (EAS still works: `eas build -p android --profile production` after
  `eas init`, if we ever want cloud builds.)

## 2. Create the app in Play Console **(you)**

1. Play Console → Create app: name **NEON Podcasts**, default language English (US), App, Free.
2. Dashboard → "Set up your app": App access (preview-mode note from launch-metadata.md), Ads (no),
   Content rating, Target audience (13+), Data safety, Government apps (no), Financial features
   (none), Health (no), Privacy policy URL `https://www.needlesslyengineeredonlinenetwork.com/privacy`.
3. Store listing: text from launch-metadata.md, icon `store-assets/play/icon-512.png`, feature
   graphic `store-assets/play/feature-graphic.png`, 2+ phone screenshots (take on the test phone).
4. Testing → **Closed testing** → create track → upload `app-release.aab` → add testers (an email
   list or a Google Group) → roll out. Share the opt-in link.
   New personal developer accounts need **12+ testers opted in for 14 days in a row** before
   Production access unlocks. The $30 phone's account counts as tester 1.

## 3. NEON Glow subscription **(you)**

Play only lets you create subscriptions after a build that includes the billing library is
uploaded (step 2.4 does that).

1. Monetize → Products → Subscriptions → Create: product id **`neon_glow`**, name "NEON Glow".
   Add base plan **`monthly`**, auto-renewing, 1 month, set the price, activate.
2. Settings → License testing: add your Google account and testers, so their purchases are free
   test purchases (they renew every few minutes and show "Test" in the app's records).

## 4. Let the server check purchases **(you, ~15 min)**

1. Google Cloud console (any project, free): enable **Google Play Android Developer API**.
2. IAM → Service accounts → create `neon-billing` → Keys → Add key → JSON. Download it.
3. Play Console → Users and permissions → Invite new user → the service account's email →
   App permissions for NEON: **View financial data** and **Manage orders and subscriptions**.
4. Worker secrets on `neon-website` (Secret Drop page, or `wrangler secret put`):
   - `PLAY_SERVICE_ACCOUNT_JSON` = the whole JSON file
   - `PLAY_RTDN_TOKEN` = any long random string (e.g. `openssl rand -hex 24`)
   - `PLAY_BILLING_ENABLED` = `1` when you want the Subscribe button to appear.
     Leave it unset and the app says "NEON Glow is coming soon."
5. Real-time notifications (renewals, cancels, refunds):
   - Cloud console → Pub/Sub → create topic `play-neon`. On the topic, grant
     `google-play-developer-notifications@system.gserviceaccount.com` the **Pub/Sub Publisher** role.
   - Create a **push** subscription on it to
     `https://www.needlesslyengineeredonlinenetwork.com/api/billing/play/rtdn?token=<PLAY_RTDN_TOKEN>`.
   - Play Console → Monetization setup → Real-time developer notifications → topic
     `projects/<project>/topics/play-neon` → Send test notification (the server answers 204).

## 5. Ship the server side

```bash
cd ~/neon/Website
npm run db:migrate      # applies db/d1/0003_play_billing.sql
npm run cf:deploy
```

## What the code does (for reference)

- App: `MobileApp/lib/billing.ts` + `app/plus.tsx` (Profile → NEON Glow). Price comes from Play.
  The app sends the purchase token to the server and only finishes the purchase after the server
  confirms it; anything unconfirmed is re-sent on the next visit or "Restore purchases".
- Server: `Website/lib/play-billing.ts`. Checks every token with Google, binds it to one NEON
  account (Play's obfuscatedAccountId must match a hash of the caller's id), acknowledges it,
  and sets `users.is_subscriber`. Notifications and an hourly sweep keep it current.
- What Plus unlocks lives in D1 `app_settings` (`plus_limit_shows_per_user`,
  `plus_limit_episodes_per_day`, `plus_limit_cost_cents_per_day`; defaults 3 / 2 / 10¢; free is 1 show, 1 episode a day, 5¢), so
  changing it needs no app update.
