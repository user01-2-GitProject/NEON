# Lane D — Mobile M1 API data layer

## Done

- Added bearer-authenticated mobile client methods for `GET /api/shows` and `GET /api/me`; the existing Browse, Following, and show-detail JSON calls remain in use.
- Added `GET /api/me`, returning only the caller's id, email, and role with `Cache-Control: no-store`; unauthenticated callers receive 401.
- Documented the JSON API and RSS import boundary. No screen redesign or database migration was needed.

## Not done / limits

- The native app still requires sign-in. The plan's signed-out Browse behavior needs a separate public-read API/auth change; existing `/api/browse` and show-detail routes require authentication.
- `/api/shows` currently returns the existing server route's broad show rows. The mobile client only types the summary fields it needs; this change does not alter that route's response.

## Checks

- `npm ci` at the repository root and `mobile/` completed.
- `npm test`: 338 passed, 0 failed.
- `cd mobile && npm run typecheck`: passed.
- `git diff --check`: passed.
- `mobile/npm ci` reported 6 moderate dependency audit findings; no audit fix was applied.

## Doubts

- Node's test runner required `--experimental-test-module-mocks` so tests could mock Expo Constants without loading React Native's Flow source. The root `test` script now enables that flag.
