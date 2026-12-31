// Temporary, for pictures on the test copy. Removed before this goes live.
import AdvancedOptions from "@/components/AdvancedOptions";
import BriefingsPanel from "@/components/BriefingsPanel";
import EpisodesPanel, { ShowRecords } from "@/components/EpisodesPanel";
import FirstEpisode from "@/components/FirstEpisode";
import GeneratePanel from "@/components/GeneratePanel";
import ShowHero from "@/components/ShowHero";
import ShowSettings from "@/components/ShowSettings";
import type { Episode, Run, Show } from "@/lib/types";
import "../../shows/[id]/show-detail.css";

export const dynamic = "force-dynamic";

export default async function Picture({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const id = "5a0c0000-0000-4000-8000-000000000002";
  const show = {
    id, user_id: "x", title: "Dry Rot", description: "An aunt, a nephew and the boat that is winning.", style_guide: "", voice_id: null, narration_mode: "auto", cadence: "manual",
    schedule_time: "18:00", timezone: "America/New_York", target_minutes: 10, rss_token: "sample", is_public: true, image_url: "https://needlesslyengineeredonlinenetwork.com/podcast-cover.png", video_url: null, fact_check_council: false,
    next_run_at: null, is_active: true, created_at: "2026-12-30T00:00:00.000Z",
  } as unknown as Show;
  const plays = { total: 0, bySource: [] } as never;
  const run = { id: "x", status: view === "failed" ? "failed" : "running", episode_id: null, error: "Couldn't look things up for this episode (the search came back empty).", started_at: new Date(Date.now() - 83_000).toISOString() } as Run;
  const episodes = [{ id: "e1", show_id: id, title: "The Garboard Plank", script: "Rosa: Did the video get wet?", show_notes: "One plank, start to finish.", audio_url: "/api/episodes/e1/audio", duration_seconds: 612, byte_size: 9_000_000, status: "published", created_at: "2026-12-30T00:00:00.000Z" }] as unknown as Episode[];
  return (
    <div className="container">
      {view ? <FirstEpisode showId={id} title="Dry Rot" art="/icon-512.png" run={run} episode={null} /> : <GeneratePanel showId={id} place="top" title="Dry Rot" narrationMode="auto" />}
      <ShowHero show={show} manager justSaved={false} plays={plays}>
        <AdvancedOptions>
          <ShowSettings show={show} owner plays={plays} />
          <BriefingsPanel showId={id} initialBriefings={[]} owner />
          <GeneratePanel showId={id} place="advanced" narrationMode="external" />
          <ShowRecords showId={id} owner rssToken="sample" councilEnabled={false} councilStrict={false} runs={[]} episodes={[]} />
        </AdvancedOptions>
        <EpisodesPanel initialEpisodes={episodes} runs={[]} owner manager rssToken="sample" showTitle="Dry Rot" showArt="/icon-512.png" />
      </ShowHero>
    </div>
  );
}
