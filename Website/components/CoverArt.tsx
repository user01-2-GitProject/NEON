"use client";

// Both covers in one place, wherever a show is set up or changed. They are the
// show page's own upload forms. Without a `showId` the show isn't made yet, so
// the pictures are handed to `onHold` and sent once it is.
import ShowArtworkForm from "@/components/ShowArtworkForm";

export type HeldCovers = { show: File | null; episode: File | null };

export default function CoverArt({ showId, art, imageUrl, episodeUrl, onHold }: {
  showId?: string;
  /** The show cover in use, starter cover included. */
  art?: string;
  imageUrl?: string | null;
  episodeUrl?: string | null;
  onHold?: (which: keyof HeldCovers, file: File | null) => void;
}) {
  return (
    <section className="panel show-lines show-covers" aria-label="Cover art">
      <h2>Cover art</h2>
      <p className="muted">Optional. Any JPG or PNG works. We crop and size it for you.</p>
      <div>
        <div>
          <h3>Show cover</h3>
          <ShowArtworkForm brief showId={showId} initialImageUrl={imageUrl} picture={art} onHold={onHold && ((file) => onHold("show", file))} />
        </div>
        <div>
          <h3>Episode cover</h3>
          <ShowArtworkForm brief episode showId={showId} initialImageUrl={episodeUrl} onHold={onHold && ((file) => onHold("episode", file))} />
        </div>
      </div>
    </section>
  );
}

/** Sends the pictures picked before the show was made. Says which didn't go. */
export async function sendCovers(showId: string, held: HeldCovers): Promise<string[]> {
  const send = async (file: File | null, query: string) => {
    if (!file) return true;
    const body = new FormData();
    body.append("file", file);
    return fetch(`/api/shows/${showId}/artwork${query}`, { method: "POST", body }).then((r) => r.ok, () => false);
  };
  const [show, episode] = await Promise.all([send(held.show, ""), send(held.episode, "?episode=1")]);
  return [...(show ? [] : ["showCoverFailed"]), ...(episode ? [] : ["episodeCoverFailed"])];
}
