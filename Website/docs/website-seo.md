# NEON website and SEO maintenance

The website lives in `Website/` in the NEON repository. Open a pull request there for changes. Use a preview deployment to check the signed-out experience before production.

| Change | Where to make it |
| --- | --- |
| Add or rename a genre | Edit `lib/genres.ts` for navigation and routing, add the desk copy in `lib/genre-editorial.ts`, and set the desk’s layout and accent in `app/[show]/genre.css`. The navy architectural print and staggered cream wallpaper are shared with the homepage via `app/neon-home.css`. On Tech, Money, History, and True Crime, compact rows link to the episode page for playback. Keep the slug unique and lowercase, with hyphens between words. |
| Move a genre URL | Add a permanent redirect in `next.config.mjs`. Update the nav, internal links, and tests to use the new canonical destination. The existing examples are `/business` → `/money` and `/culture` → `/parenting`. |
| Assign a show to a genre | Add the catalog show ID when known. Use a normalized title alias for deployments with different IDs. News shows need membership for top-story selection. News lists the latest public drops from other desks separately under Around the network. Other genre pages show only their own public, active shows with published episodes. |
| Change search titles or descriptions | Edit the route metadata. Home, Browse, and Live each have their own metadata. Genre summaries live in `lib/genre-editorial.ts` and double as search descriptions. Show metadata reads from the catalog with legacy description fallbacks. |
| Publish or correct an episode | Use the existing editorial workflow. The public `/episodes/<id>` page reads the published title, show notes, audio, and script from the catalog. Include edited, specific show notes and playable audio for an indexable episode page. |
| Change the sitemap | Edit `app/sitemap.ts`. Include canonical public pages with content. A genre appears when it has published catalog content. Keep token-bearing listener URLs, admin pages, and redirects out. |
| Change crawler rules | Edit `app/robots.ts`. Keep administrative routes out of the public discovery flow. Authentication belongs in the route and middleware. |

## Verify a release

From `Website/`, run `npm run typecheck`, `npm run build`, and `npm run test:e2e -- e2e/public-pages.spec.ts`. To test an existing preview, set `PLAYWRIGHT_BASE_URL` to its origin.

- In a signed-out session, click each genre from the homepage. Confirm the address, heading, and active link. Verify `/global` shows the Global Edition and `/news` has a playable 5W lead when published audio is available.
- Open a published episode from News and from the homepage. Verify that it plays and shows the right notes and script. Check that draft and unknown IDs do not resolve as public episodes and that editing still requires access.
- Check the canonical origin, titles, descriptions, and headings on Home, Browse, Live, a genre, a show, and an episode. Confirm `/sitemap.xml` lists the intended public pages and that `/robots.txt` points to the canonical sitemap.
- After release, use Search Console URL Inspection to check representative URLs, then compare impressions and clicks by landing page over time. When analytics is configured, count successful playback starts and outbound podcast-platform clicks. Confirm those events in the configured analytics property before reporting results.
