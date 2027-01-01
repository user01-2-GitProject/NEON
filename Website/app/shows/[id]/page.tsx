import Link from "next/link";
import { cache } from "react";
import { viewingAsOwner } from "@/lib/view-as-server";
import { canManageOwnShow } from "@/lib/show-access";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicAudioPath } from "@/lib/catalog";
import { artworkPath } from "@/lib/cover";
import { isCurrentShow } from "@/lib/show-kind";
import { sql } from "@/lib/db";
import type { Show, Briefing, Episode, Run, Pronunciation } from "@/lib/types";
import AdvancedOptions from "@/components/AdvancedOptions";
import BriefingsPanel from "@/components/BriefingsPanel";
import FirstEpisode from "@/components/FirstEpisode";
import GeneratePanel from "@/components/GeneratePanel";
import SteeringPanel from "@/components/SteeringPanel";
import EpisodesPanel, { ShowRecords, type FactCheckRunView } from "@/components/EpisodesPanel";
import { buildCouncilPrompt } from "@/lib/fact-check";
import ShowHero from "@/components/ShowHero";
import ShowSettings from "@/components/ShowSettings";
import ShareButton from "@/components/ShareButton";
import ShowSpecPanel from "@/components/ShowSpecPanel";
import VoiceClonesPanel from "@/components/VoiceClonesPanel";
import { auth } from "@/auth";
import { showPlayStats } from "@/lib/plays";
import { resolvedPublicFeedPath } from "@/lib/show-slug";
import { parseVoicesUsed, voicesCredit } from "@/lib/voices";

import "./show-detail.css";
import { showMetadata } from "./show-metadata";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// `sql` is Neon's serverless HTTP driver: every query is its own HTTPS
// round-trip, so sequential awaits serialize full round-trips. The show row
// is read twice per load — once here for metadata, once for the page — and
// raw `sql` calls are NOT deduped the way `fetch` is, so share the row
// through React cache(): one round-trip per request, not two.
const getShow = cache(async (id: string): Promise<Show | undefined> => {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return undefined;
  const rows = (await sql`select * from shows where id = ${id}`) as Show[];
  return rows[0];
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    return showMetadata(await getShow(id));
  } catch {
    return showMetadata(undefined);
  }
}

export default async function ShowPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; showCoverFailed?: string; episodeCoverFailed?: string; runId?: string }>;
}) {
  const session = await auth();
  const owner = await viewingAsOwner(session);
  const guest = !session?.user;
  const staff = (session?.user as { role?: string } | undefined)?.role === "staff";
  const { id } = await params;
  const query = await searchParams;
  const justSaved = query.saved === "1";

  const show = await getShow(id);
  if (!show) notFound();
  // The person who made the show runs it too: they see its drafts and run
  // history, make episodes and edit the setup. `owner` (NEON's own admins)
  // stays the gate for network tools: official badge, fact-check council,
  // source material, publishing by hand. Those APIs refuse members.
  const manager = owner || canManageOwnShow(session, show);
  // A hidden show is only for the people who run it, not every signed-in member.
  if (!show.is_active && !manager && !staff) notFound();

  // This page is both the owner's workbench and the public show page
  // (guests may read it), so every query below returns only what its viewer
  // may see: briefings are owner-only, drafts and run history are for owners
  // and the show's maker, and everyone else sees published episodes only. Owner-gating the buttons in the
  // panels is not access control — the rows would still ship in the page.
  // The five reads below only depend on the show id and the viewer, never on
  // each other — and each `sql` call is its own HTTPS round-trip to Neon —
  // so fire them together in one Promise.all instead of paying one
  // round-trip per query. The show lookup stays first so a missing show
  // still 404s without running the five reads behind it.
  const [briefings, pronunciations, episodes, runs, qaRunRows, plays, feedPath] = await Promise.all([
    (async () =>
      (await sql`
        select * from show_briefings where show_id = ${id} and ${owner} order by uploaded_at desc
      `) as Briefing[])(),
    (async () =>
      (await sql`
        select * from show_pronunciations where show_id = ${id} order by created_at asc
      `) as Pronunciation[])(),
    (async () =>
      (await sql`
        select * from episodes where show_id = ${id}
          and (${manager} or status = 'published')
        order by created_at desc
      `) as Episode[])(),
    // Only what the run history shows: these rows reach the maker's browser, and
    // the source snapshot and check notes are owner-only.
    (async () =>
      (await sql`
        select id, show_id, episode_id, status, cost_cents, error, attempt_count, started_at, scheduled_for
        from runs where show_id = ${id} and ${manager} order by started_at desc limit 10
      `) as Run[])(),
    // QA and fact-check notes belong to the episode card, which outlives the
    // run-history limit. The briefing snapshot also feeds the copyable prompts.
    (async () =>
      (await sql`
        select episode_id, script_qa, fact_check, fix_request, briefing_snapshot from runs
        where show_id = ${id} and episode_id is not null and ${owner}
          and (script_qa is not null or fact_check is not null or briefing_snapshot is not null)
        order by started_at desc
      `) as FactCheckRunView[])(),
    showPlayStats(sql, id),
    resolvedPublicFeedPath(sql, show),
  ]);

  // Build the council prompts here, on the server, so the client only sees
  // finished strings. An episode needs a run with a briefing to offer them.
  const councilPrompts: Record<string, { quickdraw: string; scholar: string }> = {};
  if (owner) {
    const episodesById = new Map(episodes.map((episode) => [episode.id, episode]));
    for (const run of qaRunRows) {
      if (!run.episode_id || councilPrompts[run.episode_id]) continue;
      const episode = episodesById.get(run.episode_id);
      const briefing = run.briefing_snapshot;
      if (!episode?.script?.trim() || !briefing?.trim()) continue;
      const promptFor = (persona: "quickdraw" | "scholar") => {
        const { system, user } = buildCouncilPrompt(persona, episode.script, briefing);
        return `${system}\n\n${user}`;
      };
      councilPrompts[run.episode_id] = {
        quickdraw: promptFor("quickdraw"),
        scholar: promptFor("scholar"),
      };
    }
  }

  // Only the finished prompts cross to the client; briefing snapshots stay on
  // the server. The card needs the QA and fact-check columns, not the source.
  const qaRuns: FactCheckRunView[] = qaRunRows.map(({ episode_id, script_qa, fact_check, fix_request }) => ({
    episode_id,
    script_qa,
    fact_check,
    fix_request,
  }));

  const councilEnabled = !!show.fact_check_council;
  const councilStrict = !!show.fact_check_strict;

  // A maker's brand-new show leads with its first episode: being made, then
  // ready to play for its first day.
  const only = episodes.length === 1 ? episodes[0] : null;
  const firstReady = Boolean(only?.audio_url);
  const showFirst = canManageOwnShow(session, show) && show.narration_mode !== "external"
    && (episodes.length === 0 || (only !== null && Date.now() - Date.parse(only.created_at) < 86_400_000));

  // The episode they just asked for, on any show they run: it moves at the top
  // of the page, then plays there.
  // With no run in the address (a reload, or back tomorrow) the newest one
  // counts while it is going, and for a day after it failed.
  const newest = runs[0];
  const going = (r: Run) => r.status === "running" || r.status === "queued";
  const named = runs.find((r) => r.id === query.runId);
  const follow = named && (named === newest || named.status !== "failed") ? named
    : newest && ((going(newest) && !newest.scheduled_for) || (newest.status === "failed" && Date.now() - Date.parse(newest.started_at) < 86_400_000)) ? newest
    : undefined;
  const asked = manager && show.narration_mode !== "external" ? follow : undefined;
  const askedEpisode = asked?.episode_id ? episodes.find((e) => e.id === asked.episode_id) ?? null : null;
  const beingMade = Boolean(asked && !askedEpisode?.audio_url && going(asked));
  const failed = Boolean(asked && asked.status === "failed" && !askedEpisode?.audio_url);

  // The newest recording was read by the other free service: say so.
  const newestVoices = parseVoicesUsed(episodes.find((e) => e.audio_url)?.voices);
  const standIn = newestVoices?.instead_of ? voicesCredit(newestVoices) : null;

  // One thing to do at the top: the button, unless an episode is being made or
  // the card up there has a button of its own.
  const offerNew = manager && !beingMade && !failed && (!showFirst || firstReady);
  const activeBriefings = briefings.filter((b) => b.is_active).length;

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand">NEON</span> Podcasts
        </div>
        <Link href="/" className="btn secondary">
          ← All shows
        </Link>
      </header>

      <div className="container">
        {manager && query.showCoverFailed === "1" && !show.image_url && <p role="alert" className="error">Your show was created, but its cover failed to upload. Retry below.</p>}
        {manager && query.episodeCoverFailed === "1" && !show.default_episode_art_url && <p role="alert" className="error">The episode cover failed to upload. Retry below with Upload episode cover.</p>}
        {asked ? (
          <FirstEpisode
            mayOverride={owner}
            key={`${asked.id}-${askedEpisode?.audio_url ? "ready" : "making"}`}
            showId={id}
            title={show.title}
            art={show.default_episode_art_url ?? artworkPath(show)}
            run={{ id: asked.id, status: asked.status, episode_id: asked.episode_id, error: asked.error, started_at: asked.started_at }}
            asked={asked.id === query.runId}
            episode={askedEpisode ? { id: askedEpisode.id, title: askedEpisode.title, status: askedEpisode.status, audio_url: askedEpisode.audio_url } : null}
          />
        ) : showFirst ? (
          <FirstEpisode
            mayOverride={owner}
            key={firstReady ? "ready" : "making"}
            showId={id}
            title={show.title}
            art={show.default_episode_art_url ?? artworkPath(show)}
            run={runs[0] ? { id: runs[0].id, status: runs[0].status, episode_id: runs[0].episode_id, error: runs[0].error, started_at: runs[0].started_at } : null}
            episode={only ? { id: only.id, title: only.title, status: only.status, audio_url: only.audio_url } : null}
          />
        ) : null}
        {offerNew ? <GeneratePanel showId={id} place="top" title={show.title} narrationMode={show.narration_mode === "external" ? "external" : "auto"} /> : null}
        <ShowHero show={show} manager={manager} justSaved={justSaved} plays={plays}>
          {standIn ? <p className="muted" role="note">Newest episode: {standIn}</p> : null}
          <ShareButton kind="show" id={id} title={show.title} />
          {/* "Generate now" for people who don't own a show with no schedule (jimmy,
              2026-11-26). It only ever worked for NEON's staff: for any other member
              the API answers 404, so they don't see it. */}
          {!manager && staff && show.cadence === "manual" ? <GeneratePanel showId={id} narrationMode={show.narration_mode === "external" ? "external" : "auto"} /> : null}

          {manager ? (
            <AdvancedOptions>
              <ShowSettings show={show} owner={owner} plays={plays} />
              {owner ? <BriefingsPanel showId={id} initialBriefings={briefings} owner={owner} /> : null}
              {owner ? <p className="muted">{activeBriefings ? `Episodes use ${activeBriefings} piece${activeBriefings === 1 ? "" : "s"} of source material.` : "No source material in use. Add notes, a link or a document above to build episodes on them."}</p> : null}
              {show.narration_mode !== "external" ? <GeneratePanel showId={id} place="advanced" narrationMode="external" /> : null}
              {owner ? <ShowSpecPanel showId={id} /> : null}
              {owner ? <SteeringPanel showId={id} initialStyleGuide={show.style_guide} initialRules={pronunciations} /> : null}
              {owner && show.narration_mode !== "external" ? <VoiceClonesPanel showId={id} showTitle={show.title} /> : null}
              <ShowRecords showId={id} owner={owner} rssToken={show.rss_token} feedPath={feedPath} councilEnabled={councilEnabled} councilStrict={councilStrict} runs={runs} episodes={episodes.map(({ id: episodeId, duration_seconds }) => ({ id: episodeId, duration_seconds }))} />
            </AdvancedOptions>
          ) : null}

          <EpisodesPanel
            // Published audio goes out with its public address. The bare one needs a
            // sign-in, and Google finds it in the page data and reports a 401.
            initialEpisodes={episodes.map((e) => (e.status === "published" ? { ...e, audio_url: publicAudioPath(e.audio_url, show.rss_token) } : e))}
            showTitle={show.title}
            showArt={artworkPath(show)}
            defaultEpisodeArt={show.default_episode_art_url}
            runs={runs}
            qaRuns={qaRuns}
            councilPrompts={councilPrompts}
            councilEnabled={councilEnabled}
            owner={owner}
            manager={manager}
            guest={guest}
            rssToken={show.rss_token}
            currentShow={isCurrentShow(show.style_guide)}
          />
        </ShowHero>
      </div>
    </>
  );
}
