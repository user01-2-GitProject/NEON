# neon-public-feeds

Cloudflare Worker (NEON account) in front of the website on a few addresses:

- `/<show>/feed.xml` and `/<show>/audio/<episode>.mp3`: public feeds without the private feed token
- `/episodes/<id>`: adds the 5W Global Atlas banner to 5W episodes. Every other `/episodes/...` address must go through to the website untouched.

**Change it here, not in the Cloudflare dashboard.** Merging to `main` runs the
tests and uploads `worker.js` (`.github/workflows/deploy-public-feeds.yml`),
replacing whatever code is live. Only the code is uploaded: the routes and the
`FEED_TOKENS` setting stay in Cloudflare.
