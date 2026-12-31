import Link from "next/link";
import DeleteShowButton from "@/components/DeleteShowButton";
import ListenLinksForm from "@/components/ListenLinksForm";
import OfficialToggle from "@/components/OfficialToggle";
import { genresForShow } from "@/lib/genres";
import type { PlayStats } from "@/lib/plays";
import type { Show } from "@/lib/types";

/** The rest of a show's settings, inside Advanced options. */
export default function ShowSettings({ show, owner, plays }: { show: Show; owner: boolean; plays: PlayStats }) {
  return (
    <div className="panel show-settings">
      <h2>Settings</h2>
      <p className="muted">Editing is safe. You won&apos;t start over, and your episodes stay put.</p>
      <div className="show-settings-links">
        <Link href={`/shows/${show.id}/edit`} className="btn secondary">✏️ Edit show</Link>
        <Link href={`/shows/${show.id}/edit#schedule`} className="btn secondary">🗓️ Edit schedule</Link>
        <Link href={`/shows/${show.id}/edit#genres`} className="btn secondary">🏷️ Edit genres</Link>
        {owner ? <OfficialToggle showId={show.id} initialOfficial={!!show.is_official} /> : null}
      </div>
      {genresForShow(show).length === 0 ? <p className="muted">Add genres so listeners find this show on the genre pages.</p> : null}
      {plays.total > 0 ? (
        <p className="muted play-sources">Where people listen: {plays.bySource.map((row) => `${row.label} ${row.plays.toLocaleString("en-US")}`).join(" · ")}</p>
      ) : null}
      {owner ? <ListenLinksForm showId={show.id} initialApple={show.apple_podcasts_url ?? null} initialSpotify={show.spotify_url ?? null} /> : null}
      {owner ? <DeleteShowButton showId={show.id} showTitle={show.title} /> : null}
    </div>
  );
}
