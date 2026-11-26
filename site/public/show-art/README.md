# Show art served from the site

Every show currently uses its official still cover from its own feed
folder (`/<slug>/show-cover-*.jpg`, set as `art` in `src/App.tsx`).

To give a show an animated cover instead:

1. Put the file here as `<slug>/cover.gif` (PNG, JPEG and WebP work too;
   5 MB max, same as the `/upload/` page).
2. Point that show's `art` in `src/App.tsx` SHOWS at `/show-art/<slug>/cover.gif`,
   and update the show page's `og:image` and image preload to match.

Vite copies `public/` as-is, so a GIF keeps all its frames.
The 2026-11-23 placeholder GIF/PNG test files were removed on 2026-11-25
once the pipeline was proven.
