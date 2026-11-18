/* Video helpers for the in-site Watch experience (item 65): the YouTube
   playlist URLs the show pages already carry, turned into
   privacy-enhanced embeds — plus the VideoObject schema the show pages
   and the video sitemap share. Pure strings in, strings out; no DOM or
   React here, so this runs under node:test like ./format. */

export const YOUTUBE_NOCOOKIE_ORIGIN = 'https://www.youtube-nocookie.com'

/* A YouTube playlist URL carries its id in the list= query parameter.
   Anything else — a channel page, a watch URL, a bare domain — is not a
   playlist, so it returns null and the show page links out instead of
   embedding something unverified. Only www.youtube.com / youtube.com
   hosts are accepted, so a lookalike domain can never smuggle an id in. */
export function playlistIdFromUrl(url: string | null | undefined): string | null {
  if (!url) return null
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.hostname !== 'www.youtube.com' && parsed.hostname !== 'youtube.com') return null
  const list = parsed.searchParams.get('list')
  if (!list || !/^PL[0-9A-Za-z_-]{2,}$/.test(list)) return null
  return list
}

/* Privacy-enhanced embed: the nocookie domain sets no YouTube cookies
   until the visitor presses play (the facade in VideoPlayer means the
   iframe itself is not even created until then). enablejsapi=1 lets the
   page pause the player through postMessage — that is how the video
   side of the shared playback coordination works. rel=0 keeps the
   post-play suggestions inside the network's own channel. */
export function youtubeNocookieEmbedUrl(playlistId: string): string {
  return `${YOUTUBE_NOCOOKIE_ORIGIN}/embed/videoseries?list=${encodeURIComponent(playlistId)}&enablejsapi=1&rel=0`
}

export type VideoObjectInput = {
  name: string
  description: string
  thumbnailUrl: string
  contentUrl: string
  embedUrl: string
  pageUrl: string
}

/* VideoObject for one show's YouTube playlist — the same object the
   show page's static JSON-LD and the video sitemap describe. No
   uploadDate: a playlist has no single publish date, and an invented
   one would be a false claim. The thumbnail is the show's own cover
   art, which the site already serves. */
export function videoObjectSchema(input: VideoObjectInput): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: input.name,
    description: input.description,
    thumbnailUrl: input.thumbnailUrl,
    contentUrl: input.contentUrl,
    embedUrl: input.embedUrl,
    author: {
      '@type': 'Organization',
      name: 'Needlessly Engineered Online Network',
      url: 'https://www.needlesslyengineeredonlinenetwork.com/',
    },
    isPartOf: {
      '@type': 'WebPage',
      url: input.pageUrl,
    },
  }
}
