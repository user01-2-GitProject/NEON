import Link from "next/link";
import { viewingAsOwner } from "@/lib/view-as-server";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { splitIntoSentences } from "@/lib/audio-splice";
import { sql } from "@/lib/db";
import EpisodeArtworkForm from "@/components/EpisodeArtworkForm";
import TranscriptEditor from "@/components/TranscriptEditor";
import { artworkPath } from "@/lib/cover";
import { episodeArtwork } from "@/lib/episode-art";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { alternates: { canonical: `/episodes/${id}/edit` }, robots: { index: false } };
}

type EpisodeRow = {
  id: string;
  show_id: string;
  title: string;
  script: string;
  audio_url: string | null;
  status: string;
  show_title: string;
  image_url: string | null;
  show_image_url: string | null;
};

// Owner-only page (middleware gates the splice POST; this gates the screen).
// With audio, the server re-reads from the first changed sentence to the end in
// the show's voice and crossfades it into the existing mp3.
export default async function EditEpisodePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  const owner = await viewingAsOwner(session);
  const { id } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();

  const rows = (await sql`
    select e.*, s.title as show_title, s.image_url as show_image_url
    from episodes e join shows s on s.id = e.show_id
    where e.id = ${id}
  `) as EpisodeRow[];
  const episode = rows[0];
  if (!episode) notFound();
  if (!owner) redirect(`/shows/${episode.show_id}`);

  const script = episode.script || "";
  const sentences = splitIntoSentences(script);
  const gaps = [0, ...sentences.map((s) => s.end)].map((from, i) => script.slice(from, sentences[i]?.start));

  return (
    <>
      <header className="topbar">
        <h1>
          <span className="brand">NEON</span> Podcasts
        </h1>
        <Link href={`/shows/${episode.show_id}`} className="btn secondary">
          ← Back to {episode.show_title}
        </Link>
      </header>
      <div className="container">
        <EpisodeArtworkForm
          episodeId={episode.id}
          imageUrl={episodeArtwork(episode)}
          showCoverUrl={artworkPath({ id: episode.show_id, title: episode.show_title, image_url: episode.show_image_url })}
        />
        <div className="panel">
          <h2>Edit the transcript: {episode.title}</h2>
          <p className="muted">
            {episode.audio_url
              ? "Change as many sentences as you like, then press Save all. The audio is re-read once in this show's voice, from the first changed sentence to the end; what comes before it stays as it is."
              : "Change as many sentences as you like, then press Save all. There is no audio yet, so only the transcript changes."}
          </p>

          {episode.audio_url ? (
            <div className="notice-safe" role="note">
              <strong>Accuracy note:</strong> this voice service does not return per-sentence timestamps. The join is
              estimated from sentence word counts, so a pause or an unusually paced sentence can shift it by a fraction
              of a second. Listen before publishing.
            </div>
          ) : null}

          {sentences.length === 0 ? (
            <p className="muted">There is no transcript to edit yet.</p>
          ) : (
            <TranscriptEditor
              episodeId={episode.id}
              title={episode.title}
              audioUrl={episode.audio_url}
              sentences={sentences.map((s) => script.slice(s.start, s.end))}
              gaps={gaps}
            />
          )}

          <p className="muted" style={{ marginTop: 16 }}>
            Need the whole script? <a href={`/api/episodes/${episode.id}/script`}>Download it as Markdown</a>.
          </p>
        </div>
      </div>
    </>
  );
}
