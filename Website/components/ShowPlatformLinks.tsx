import { parseListenLink } from "@/lib/listen-links";

export default function ShowPlatformLinks({ apple, spotify }: {
  apple?: string | null;
  spotify?: string | null;
}) {
  const appleLink = parseListenLink("apple", apple);
  const spotifyLink = parseListenLink("spotify", spotify);
  const appleHref = "value" in appleLink ? appleLink.value : null;
  const spotifyHref = "value" in spotifyLink ? spotifyLink.value : null;
  if (!appleHref && !spotifyHref) return null;

  return (
    <nav className="show-platform-links" aria-label="Listen on podcast platforms">
      {appleHref ? <a className="btn secondary" href={appleHref}>Listen on Apple Podcasts</a> : null}
      {spotifyHref ? <a className="btn secondary" href={spotifyHref}>Listen on Spotify</a> : null}
    </nav>
  );
}
