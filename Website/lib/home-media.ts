// What fills the newer home page sections. Edit here, no code changes needed.

/** NEON's YouTube channel (@N.E.O.Network). */
export const YOUTUBE_CHANNEL_URL = "https://www.youtube.com/@N.E.O.Network";
const YOUTUBE_CHANNEL_ID = "UCgFSwTL3MBNvrL9wD2ah5Lw";
/** The onboarding video's id once it's made; until then the channel's uploads play. */
export const ONBOARDING_VIDEO_ID: string | null = null;

/** Muted autoplay (browsers block autoplay with sound); the viewer can unmute. */
export function homeVideoSrc(): string {
  const base = "https://www.youtube-nocookie.com/embed/";
  const opts = "autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1";
  if (ONBOARDING_VIDEO_ID) return `${base}${ONBOARDING_VIDEO_ID}?${opts}&loop=1&playlist=${ONBOARDING_VIDEO_ID}`;
  // A channel's uploads playlist is its id with UC swapped for UU.
  return `${base}videoseries?list=UU${YOUTUBE_CHANNEL_ID.slice(2)}&${opts}`;
}

export type BlogPost = { href: string; title: string; blurb: string; date: string };
/** Newest first. The home page shows four; empty spots read "Coming soon". */
export const BLOG_POSTS: BlogPost[] = [
  {
    href: "/blog/one-shot-atlas",
    title: "One prompt, one morning paper",
    blurb: "We one-shot The 5W Global Atlas: a single prompt, a live 3D globe of the day's news.",
    date: "Dec 2026",
  },
];

export type GalleryPiece = { src: string; title: string; kind: "portrait" | "deco" };
/** Portraits and art deco pieces for the gallery, as they're provided. */
export const GALLERY: GalleryPiece[] = [];
