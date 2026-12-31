import { saysItIsMadeUp } from "@/lib/current-facts";
import { cleanEpisodeTitle, shortDateLabel } from "@/lib/episode-title";
import { randomUUID } from "node:crypto";
import { getSql, sql } from "@/lib/db";
import { advanceShowSlot, nextSlotAfter } from "@/lib/cadence";

function nextSlotIso(show: { cadence: string; schedule_time: string; timezone: string; air_days?: number[] | null }, from: string): string | null {
  return nextSlotAfter(show, from)?.toISOString() ?? null;
}
import { generateScript, estimateCostCents, mostImportant } from "@/lib/claude";
import { synthesize, estimateDurationSeconds } from "@/lib/tts";
import { recordingSeconds } from "@/lib/recording-length";
import { PLUG_SECONDS } from "@/lib/script-length";
import { applyPronunciations, isNeverSay } from "@/lib/pronounce";
import { checkScript, needsRewrite, rewriteNotes } from "@/lib/script-check";
import { runScriptQa, type ScriptQa } from "@/lib/script-qa";
import { withPlugAudio } from "@/lib/neon-plug";
import { showPace } from "@/lib/show-pace";
import { runFactCheck } from "@/lib/fact-check";
import { fixNotesFor, runReputationCheck, unsettled, type ReputationResult } from "@/lib/reputation-check";
import { showSubject } from "@/lib/limits";
import { hasExactTarget, isPastShow, needsFreshEpisodes, needsSources, showLanguage } from "@/lib/show-kind";
import { runCrewForEpisode } from "@/lib/council-runner";
import { setCostRun, trackCosts } from "@/lib/cost-log";
import { getStorage } from "@/lib/storage";
import { selectBriefings, todayIn } from "@/lib/episode-spec";
import { researchBrief, defaultResearchBrief, isCurrentShow, councilRequired, needsGradeA, lookUp, lookUpStory, lookUpTopics, pastShowBrief, researchBriefing, showTarget, sourcesNote, SEARCH_COST_CENTS } from "@/lib/research";
import { resourcesForRun } from "@/lib/membership";
import { FreeCapacityError, freeOnly, outOfFreeCapacity, resources, withResources } from "@/lib/resources";
import type { Show, Briefing, Episode, NarrationMode, Pronunciation } from "@/lib/types";
import { captureServerException } from "@/sentry.server.config";

export const MAX_SCHEDULED_ATTEMPTS = 5;
/** About 13 minutes of speech: the most this run reads aloud itself. */
const INLINE_AUDIO_CHARS = 10_000;
/** A member's story gets fewer look-ups than NEON's own: three at most. */
const memberStoryMinutes = (minutes: number) => Math.min(24, Math.ceil((minutes * 2) / 3));

const SHOW_DELETED_MID_RUN = "This show was deleted while the episode was being made.";

// A voice failure explained in words a show owner can act on. Provider
// details stay in the server log and the runs table.
export function friendlyVoiceError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/^That voice needs your own key|^Cloned voices come with|^You've used all/.test(message)) return `The script is saved. ${message}`;
  if (/^Free voice failed/.test(message)) {
    return "The script is saved, but the free voice didn't answer. Press Make audio on the episode to try again, or pick another voice under Change anything.";
  }
  if (/^No OpenAI voice key/.test(message)) {
    return "The script is saved, but there's no voice key yet. Add one under Settings → Voice, then press Make audio on the episode.";
  }
  return "The script is saved, but the voice step failed. Check Settings → Voice, then press Make audio on the episode to try again.";
}

export interface ScheduledRunContext {
  id: string;
  scheduledFor: string;
}

// Same test as showUsesClone() in lib/clone-render.ts, kept inline so this
// module doesn't load the cloned-voice code unless a show needs it.
const usesCloneVoice = (show: { voice_id?: string | null; hosts?: { voice: string }[] | null }) =>
  [show.voice_id, ...(Array.isArray(show.hosts) ? show.hosts.map((h) => h?.voice) : [])].some((v) => /^\s*(clone|pocket):/i.test(v || ""));
const startCloneRender = async (episodeId: string, runId: string) =>
  (await import("@/lib/clone-render")).startCloneRender(episodeId, runId);
const startAudio = async (episodeId: string, runId: string) =>
  (await import("@/lib/start-audio")).startAudio(episodeId, runId);

// A regeneration reuses an existing episode row (and its id, so RSS listeners
// keep getting the same URL) and an existing run row created by the API route.
export interface RegenerateTarget {
  episodeId: string;
  runId: string;
}

// One run = one episode for a show. Reads active briefings and writes a script
// via Claude, then either:
//   - "auto":     renders audio via TTS, stores the mp3 → a published episode.
//   - "external": skips TTS and saves a script-only draft. The user narrates it
//                 externally (e.g. in Muse) and uploads the finished mp3 into the
//                 episode via POST /api/episodes/[id]/audio (Pattern A).
export function generateEpisode(...args: Parameters<typeof writeEpisode>): ReturnType<typeof writeEpisode> {
  const [showId, , scheduledRun, target, existingRunId] = args;
  return trackCosts(sql, null, async () =>
    withResources(await resourcesForRun(sql, showId, target?.runId ?? scheduledRun?.id ?? existingRunId), () => writeEpisode(...args)));
}

/** A run is cut off after 15 minutes, and a correction with its new check takes
 * up to four. */
const LAST_ROUND_MS = 10 * 60_000;
/** The reviewer's rewrite and its second look: skipped when they would leave
 * the fact check no time. */
const REWRITE_MS = 3 * 60_000;

async function writeEpisode(
  showId: string,
  modeOverride?: NarrationMode,
  scheduledRun?: ScheduledRunContext,
  target?: RegenerateTarget,
  existingRunId?: string,
): Promise<{ episode: Episode; runId: string; voiceError?: string; scriptQa?: ScriptQa | null }> {
  const lastRoundBy = Date.now() + LAST_ROUND_MS;
  const showRows = (await sql`select * from shows where id = ${showId}`) as Show[];
  const show = showRows[0];
  if (!show) throw new Error("Show not found");
  // After moving to a smaller plan, a long show is made at the plan's length.
  const longest = resources()?.maxMinutes;
  if (longest) show.target_minutes = Math.min(show.target_minutes, longest);

  const mode: NarrationMode =
    modeOverride ?? (show.narration_mode === "external" ? "external" : "auto");
  // Cloned voices are recorded on the server piece by piece, which takes far
  // longer than this run may last (lib/clone-render.ts): the script is saved as
  // a draft, like "external", and recording starts right after.
  const queuedAudio = mode === "auto" && (Boolean(existingRunId) || usesCloneVoice(show));

  const briefings = (await sql`
    select * from show_briefings
    where show_id = ${showId} and is_active = true
    order by uploaded_at asc
  `) as Briefing[];

  const pronunciations = (await sql`
    select * from show_pronunciations where show_id = ${showId} order by created_at asc
  `) as Pronunciation[];

  // At most one ready, due episode plan is used per run; other plans wait.
  // An episode made ahead of air picks the plans due on its air day.
  const slotDay = scheduledRun ? todayIn(show.timezone, new Date(scheduledRun.scheduledFor)) : todayIn(show.timezone);
  const selection = selectBriefings(briefings, slotDay);
  const planBriefingId = selection.plan?.briefingId;

  const briefingSnapshot = selection.docs
    .map((b) => `### ${b.filename}\n${b.content_md}`)
    .join("\n\n");

  // A used plan is switched off so the next run doesn't repeat it.
  const finish = async <T,>(result: T): Promise<T> => {
    if (planBriefingId) {
      await sql`update show_briefings set is_active = false where id = ${planBriefingId}`;
    }
    return result;
  };

  // A regeneration already has both rows; everything else makes its own run.
  let runId = target?.runId ?? scheduledRun?.id ?? existingRunId;
  if (!runId) {
    const runRows = (await sql`
      insert into runs (show_id, status, briefing_snapshot)
      values (${showId}, 'running', ${briefingSnapshot})
      returning id
    `) as { id: string }[];
    runId = runRows[0].id;
  }
  setCostRun(runId);

  let pendingAudioEpisodeId: string | undefined;
  let scriptSaved = false;
  // What the run stores as its briefing_snapshot; the fact-check must see exactly this.
  let storedSnapshot = briefingSnapshot;
  try {
    if (scheduledRun) {
      await sql`
        update runs set briefing_snapshot = ${briefingSnapshot}
        where id = ${runId} and show_id = ${showId}
      `;
    }

    // The date the writer is given and the script is checked against. A
    // scheduled run airs on its slot's day in the show's time zone.
    const today = todayIn(show.timezone);
    const airDate = scheduledRun ? todayIn(show.timezone, new Date(scheduledRun.scheduledFor)) : today;
    const currentShow = isCurrentShow(show.style_guide);
    if (!show.fact_check_council && (needsGradeA(show) || (!show.fact_check_override && councilRequired(show)))) {
      await sql`update shows set fact_check_council = true where id = ${showId}`;
      show.fact_check_council = true;
    }

    // Shows that ask for it get one web look-up first; what it found becomes
    // one more briefing (and the episode's sources). Shows about now (news,
    // markets, "this week") are looked up even without that section, from
    // the rest of their setup, so they're never written from memory. So are a
    // news or sports show that was given no source material and a long history
    // or true-crime show.
    const ownBrief = researchBrief(show.style_guide);
    let docs = selection.docs;
    let research: (Awaited<ReturnType<typeof lookUp>> & { inParts?: boolean; lookUps?: number }) | null = null;
    // Members' plans pay for about one look-up an episode (lib/plans.ts), so
    // only NEON's own shows get as many as their length needs. A failed lookup
    // counts as a member show (fail closed); null means an owner-less legacy
    // show, which only owners could have made.
    const subject = await showSubject(sql, show.id).catch(() => "unknown" as const);
    const memberShow = subject === "unknown" || subject?.isOwner === false;
    const tellsStory = !currentShow && isPastShow(show);
    const storyBrief = !ownBrief && tellsStory && !memberShow ? pastShowBrief(show, selection.docs) : null;
    const brief = ownBrief ?? storyBrief ?? defaultResearchBrief(show.style_guide, show.description, !selection.docs.length && needsSources(show));
    if (brief) {
      // Shows made from the four questions are searched for by their exact target.
      // One that nothing fits stops, so NEON's own shows are looked up as before.
      const target = show.is_official ? "" : showTarget(show.style_guide);
      const args = {
        showTitle: show.title,
        showDescription: show.description,
        brief,
        today,
        airDate,
        timezone: show.timezone,
        episodeTitle: selection.plan?.title || undefined,
        priority: mostImportant(show.style_guide),
        ...(target && !tellsStory ? { target } : {}),
      };
      // One true story per episode: pick it, then look the story itself up.
      const story = async () => {
        const past = (await sql`
          select title from episodes where show_id = ${showId} order by created_at desc limit 40
        `) as { title: string }[];
        return lookUpStory(args, { minutes: memberShow ? memberStoryMinutes(show.target_minutes) : show.target_minutes, pastTitles: past.map((e) => e.title) });
      };
      const topics = () => (memberShow ? lookUp(args) : lookUpTopics(args, { minutes: show.target_minutes }));
      if (ownBrief) {
        research = await (tellsStory ? story() : topics());
      } else {
        // The owner didn't ask for this look-up, so its failure doesn't stop
        // the run; a show about now is held as a draft below instead.
        try {
          research = await (storyBrief ? story() : topics());
        } catch (err) {
          // A standard episode waits for the free AI rather than go without facts.
          if (freeOnly() && outOfFreeCapacity(err)) throw err;
          console.warn(`[research] default look-up failed: ${err instanceof Error ? err.message : String(err)}`);
          captureServerException(err, "default research");
        }
      }
    }
    if (research) {
      const looked = researchBriefing(research, today);
      docs = [...selection.docs, looked];
      storedSnapshot = `${briefingSnapshot}\n\n### ${looked.filename}\n${looked.content_md}`;
      await sql`
        update runs set briefing_snapshot = ${storedSnapshot}
        where id = ${runId} and show_id = ${showId}
      `;
    }

    const recentEpisodes = (await sql`
      select title, show_notes from episodes
      where show_id = ${showId}
      order by created_at desc
      limit 5
    `) as { title: string; show_notes: string }[];

    // Facts from now: a look-up, or briefings the owner gave for this episode.
    // A show about now needs the look-up: the owner's standing briefings
    // (a list of trusted outlets, say) aren't today's news.
    const freshFacts = Boolean(research) || (!currentShow && selection.docs.length > 0);

    const pace = await showPace(sql, showId);
    // Only shows made from the four questions learn from the example scripts
    // (same test as hasCharacters() in lib/claude.ts); the rest stay as they were.
    const examples = /^##\s+How each host talks\s*$/im.test(show.style_guide || "")
      ? await (await import("@/lib/writer-examples")).examplesFor(sql, show)
      : "";
    const scriptArgs = {
      showTitle: show.title,
      showDescription: show.description,
      targetMinutes: show.target_minutes,
      wordsPerMinute: pace,
      briefings: docs,
      styleGuide: show.style_guide,
      episodeTitle: selection.plan?.title || undefined,
      recentEpisodes,
      neverSay: pronunciations.filter((p) => isNeverSay(p.term)).map((p) => ({ term: p.term, say_as: p.say_as })),
      hosts: show.hosts || undefined,
      ...(examples ? { examples } : {}),
      today,
      airDate,
      timezone: show.timezone,
      currentShow,
      freshFacts,
      lookedUp: Boolean(research),
      language: showLanguage(show.style_guide),
    };
    let { result, model, inputTokens, outputTokens } = await generateScript(scriptArgs);

    // Check the script before it becomes audio. A draft with a real problem
    // (repeats, leftover blanks or markup, cut off) gets one rewrite; what's
    // still wrong after that is noted on the run for the owner to see.
    const dateCheck = { airDate, currentShow };
    let issues = checkScript(result.script, show.target_minutes, dateCheck, pace);
    if (needsRewrite(issues)) {
      console.warn(`[script-check] rewriting: ${issues.map((i) => i.kind).join(", ")}`);
      const second = await generateScript({ ...scriptArgs, previous: result, fixNotes: rewriteNotes(issues) });
      inputTokens += second.inputTokens;
      outputTokens += second.outputTokens;
      const secondIssues = checkScript(second.result.script, show.target_minutes, dateCheck, pace);
      if (secondIssues.length <= issues.length) {
        result = second.result;
        model = second.model;
        issues = secondIssues;
      }
    }
    // A show about now is held as a draft when it had no fresh facts or still
    // gives the wrong date, so a stale episode never publishes by itself.
    const draftHold = currentShow && !freshFacts
      ? "Held as a draft: no current facts could be found for this episode, so it may be out of date."
      : issues.some((i) => i.kind === "wrong-date")
        ? "Held as a draft: the script still gives the wrong date."
        : null;

    // B1: a cheap QA pass over the finished script. Its notes are stored on
    // the run for the owner; they never rewrite the script or block publishing.
    const scriptQa = await runScriptQa({ script: result.script, styleGuide: show.style_guide });
    const qaJson = JSON.stringify(scriptQa);

    // Fact-check layer 1: free models compare the script to the briefing
    // snapshot. Notes are stored for the owner; they never block publishing
    // by themselves (the council gate below does, for opted-in shows).
    const factCheck = show.fact_check_council
      ? { notes: [], model: null, checked_at: null }
      : await runFactCheck({ script: result.script, briefingSnapshot: storedSnapshot });
    const fcJson = JSON.stringify(factCheck);

    // Reputation manager: a quality gate that reviews the script for brand
    // safety, accuracy, tone, timing, and legal issues. When the script
    // doesn't earn an A, the manager's rewrite guidance is fed back to the
    // writer for one more pass. A grade of F holds the episode as a draft.
    // A show made from the four questions, and any member's show, is reviewed by
    // its own language choice, gets a second rewrite, and stays a draft while
    // something that can't go out is still in it. Before Dec 30, 2026 an episode
    // went out after one rewrite, whatever the second review said.
    // NEON's own shows keep to their slot: a problem is noted, never a new reason
    // to stop or hold them (5:01 comes out at 5:01).
    const houseRules = !show.is_official && (memberShow || hasExactTarget(show.style_guide)) ? { language: showLanguage(show.style_guide) } : undefined;
    let reputationCheck: ReputationResult | null = null;
    try {
      const requiredGrade = needsFreshEpisodes(show) ? "A" as const : "B" as const;
      const review = () => runReputationCheck({
        script: result.script,
        briefingSnapshot: storedSnapshot,
        showTitle: show.title,
        showDescription: show.description || "",
        airDate,
        requiredGrade,
        ...(houseRules ? { rules: houseRules } : {}),
      });
      reputationCheck = await review();
      for (let round = 0; round < (houseRules ? 2 : 1); round++) {
        if (reputationCheck.verdict !== "revise" || !(reputationCheck.rewrite_guidance || reputationCheck.must_fix?.length) || Date.now() >= lastRoundBy - REWRITE_MS) break;
        // The second rewrite is only for what can't go out.
        if (round && !unsettled(reputationCheck)) break;
        console.warn(`[reputation] ${show.title}: grade ${reputationCheck.grade}, rewriting`);
        const revised = await generateScript({ ...scriptArgs, previous: result, fixNotes: fixNotesFor(reputationCheck) });
        inputTokens += revised.inputTokens;
        outputTokens += revised.outputTokens;
        result = revised.result;
        model = revised.model;
        issues = checkScript(result.script, show.target_minutes, dateCheck, pace);
        const again = await review();
        // A review that couldn't run says nothing about what the last one found.
        reputationCheck = houseRules && !again.model ? { ...reputationCheck, checked_at: again.checked_at } : again;
      }
    } catch (err) {
      console.error(`[reputation] ${err instanceof Error ? err.message : String(err)}`);
    }
    const stillWrong = houseRules ? unsettled(reputationCheck) : null;
    // Without its review a member's episode would be held as a draft for good.
    if (freeOnly() && !reputationCheck?.model) throw new FreeCapacityError("the review");
    const repJson = reputationCheck ? JSON.stringify(reputationCheck) : null;

    // Shows that opted in to the fact-check council stay drafts until the
    // council has passed them, even in auto mode. A reputation hold also
    // keeps the episode as a draft.
    // Members' episodes also wait as drafts when the review couldn't run, so
    // nothing unchecked from a member goes public.
    const reputationHold = reputationCheck?.verdict === "hold" || Boolean(stillWrong) || (memberShow && !reputationCheck?.model);
    const reputationNote = reputationCheck
      ? `Reputation: grade ${reputationCheck.grade}${reputationCheck.verdict === "hold" ? " (held)" : ""}${reputationCheck.notes?.length ? ` — ${reputationCheck.notes.map((n) => n.message).join("; ")}` : ""}.`
      : null;
    // Written twice and still telling listeners that looked-up news is fiction.
    const holdReason = draftHold ?? (research && saysItIsMadeUp(result.script)
      ? "Held as a draft: the script tells listeners its news is made up."
      : null);
    const checkNote = [
      ...(holdReason ? [holdReason] : []),
      ...(reputationHold ? [stillWrong ? `Held by reputation manager: this still has to change. ${stillWrong}` : "Held by reputation manager: the script didn't pass brand review."] : []),
      ...(reputationNote ? [reputationNote] : []),
      ...(issues.length ? [`Script check: ${issues.map((i) => i.message).join(" ")}`] : []),
    ].join(" ") || null;
    const autoStatus = show.fact_check_council || holdReason || reputationHold ? "draft" : "published";

    // A planned episode keeps the title it was planned with; otherwise the
    // writer's title is tidied into a clean automatic one (lib/episode-title).
    if (selection.plan?.title) result.title = selection.plan.title;
    else result.title = cleanEpisodeTitle(result.title, {
      showTitle: show.title,
      dateLabel: shortDateLabel(scheduledRun ? new Date(scheduledRun.scheduledFor) : new Date(), show.timezone),
    });
    if (research) {
      inputTokens += research.inputTokens;
      outputTokens += research.outputTokens;
      result.show_notes = `${result.show_notes}${sourcesNote(research.sources)}`;
    }

    let duration = estimateDurationSeconds(result.script, pace) + PLUG_SECONDS;
    const costCents = estimateCostCents(inputTokens, outputTokens, model) + (research && !research.model?.endsWith(":free") ? SEARCH_COST_CENTS * (research.lookUps ?? 1) : 0);

    // No audio until the script is correct: when a check still has to pass (or
    // already failed), the script is saved first and read aloud only after.
    // So is a long one: its audio is made in pieces, which this run has no time for.
    const checkFirst = mode === "auto" && !queuedAudio && (autoStatus === "draft" || result.script.length > INLINE_AUDIO_CHARS);
    if (mode === "external" || queuedAudio || checkFirst) {
      if (scheduledRun) {
        const episodeId = randomUUID();
        const results = await getSql().transaction((tx) => [
          tx`
            insert into episodes
              (id, show_id, title, script, show_notes, duration_seconds, status, scheduled_for)
            values
              (${episodeId}, ${showId}, ${result.title}, ${result.script}, ${result.show_notes},
               ${duration}, 'draft', ${scheduledRun.scheduledFor})
            returning *
          `,
          tx`
            update runs set
              status = 'done', episode_id = ${episodeId}, model = ${model},
              tts_provider = ${queuedAudio ? "queued" : "external"}, cost_cents = ${costCents}, error = ${checkNote},
              script_qa = ${qaJson}, fact_check = ${fcJson}, reputation_check = ${repJson},
              next_attempt_at = null, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            where id = ${runId} and status = 'running'
            returning id
          `,
          tx`
            update shows set next_run_at = ${nextSlotIso(show, scheduledRun.scheduledFor)}
            where id = ${showId} and next_run_at = ${scheduledRun.scheduledFor}
          `,
        ]);
        const draft = (results[0] as Episode[])[0];
        // Cancelled while the script was being written: drop the new draft.
        if (!results[1]?.length) {
          await sql`delete from episodes where id = ${episodeId} and status = 'draft'`;
          return finish({ episode: draft, runId, scriptQa });
        }
        scriptSaved = true;
        await runBuiltInCrew(show.fact_check_council, draft.id, lastRoundBy);
        if (queuedAudio) await startCloneRender(draft.id, runId);
        if (checkFirst) await startAudio(draft.id, runId);
        return finish({ episode: draft, runId, scriptQa });
      }

      // Script-only: create a draft episode, no TTS. The user uploads the mp3.
      // A regeneration keeps the old id (and drops any audio it had) so links
      // stay stable while the new script waits to be narrated.
      const episodeRows = target
        ? (await sql`
            update episodes set
              title = ${result.title}, script = ${result.script},
              show_notes = ${result.show_notes}, duration_seconds = ${duration},
              audio_url = null, byte_size = null, audio_content_type = null,
              status = 'draft', published_at = null
            where id = ${target.episodeId}
            returning *
          `) as Episode[]
        : (await sql`
            insert into episodes
              (show_id, title, script, show_notes, duration_seconds, status)
            values
              (${showId}, ${result.title}, ${result.script}, ${result.show_notes},
               ${duration}, 'draft')
            returning *
          `) as Episode[];
      const episode = episodeRows[0];
      if (target) await getStorage().delete(target.episodeId);

      const saved = (await sql`
        update runs set
          status = 'done',
          episode_id = ${episode.id},
          model = ${model},
          tts_provider = ${queuedAudio ? "queued" : "external"},
          cost_cents = ${costCents},
          error = ${checkNote},
          script_qa = ${qaJson}, fact_check = ${fcJson}, reputation_check = ${repJson},
          finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        where id = ${runId} and status = 'running' and (${Boolean(target)} or episode_id is null)
        returning id
      `) as { id: string }[];
      // Cancelled while the script was being written, or written twice: drop the new draft.
      if (!saved[0] && !target) {
        await sql`delete from episodes where id = ${episode.id} and status = 'draft'`;
      }
      scriptSaved = Boolean(saved[0]);
      if (saved[0]) await runBuiltInCrew(show.fact_check_council, episode.id, lastRoundBy);
      if (saved[0] && queuedAudio) await startCloneRender(episode.id, runId);
      if (saved[0] && checkFirst) await startAudio(episode.id, runId);

      return finish({ episode, runId, scriptQa });
    }

    // "auto": render audio and publish. Pronunciations affect only the text
    // handed to TTS; the episode row below still stores the original script.
    let tts: Awaited<ReturnType<typeof synthesize>>;
    try {
      tts = await synthesize(applyPronunciations(result.script, pronunciations), show.voice_id, show.hosts, { userId: show.user_id, showId: show.id, standIn: true });
    } catch (voiceErr) {
      // Scheduled runs retry the whole run. A run someone pressed keeps the
      // script as a draft, so a voice problem never throws away the writing.
      if (scheduledRun) throw voiceErr;
      const raw = voiceErr instanceof Error ? voiceErr.message : String(voiceErr);
      console.error(`[voice] ${raw}`);
      // A pressed run returns the draft instead of throwing, so the
      // background funnel never sees this failure — report here or a
      // manual voice failure is invisible in Sentry. Scheduled runs
      // rethrow above and are reported by the funnel instead.
      captureServerException(voiceErr, "manual voice");
      if (target) {
        // Leave the existing episode exactly as it was: a regeneration that
        // couldn't make audio must not take a working mp3 offline.
        const oldRows = (await sql`select * from episodes where id = ${target.episodeId}`) as Episode[];
        await sql`
          update runs set
            status = 'failed', episode_id = ${target.episodeId}, model = ${model},
            cost_cents = ${costCents}, error = ${`voice: ${raw}`}, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
          where id = ${runId}
        `;
        return { episode: oldRows[0], runId, voiceError: friendlyVoiceError(voiceErr) };
      }
      const draftRows = (await sql`
        insert into episodes (show_id, title, script, show_notes, duration_seconds, status)
        values (${showId}, ${result.title}, ${result.script}, ${result.show_notes}, ${duration}, 'draft')
        returning *
      `) as Episode[];
      await sql`
        update runs set
          status = 'failed', episode_id = ${draftRows[0].id}, model = ${model},
          cost_cents = ${costCents}, error = ${`voice: ${raw}`}, script_qa = ${qaJson}, fact_check = ${fcJson}, reputation_check = ${repJson}, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        where id = ${runId}
      `;
      return finish({ episode: draftRows[0], runId, voiceError: friendlyVoiceError(voiceErr), scriptQa });
    }
    // The NEON plug (plug-1 / plug-2 audio folders) opens and closes every episode.
    tts = { ...tts, ...(await withPlugAudio(tts.audio, tts.contentType)) };
    // The saved length is the real recording (plugs included) when it can be
    // measured; the word estimate above is the fallback.
    duration = await recordingSeconds(tts.audio, result.script);
    const byteSize = tts.audio.length;

    if (scheduledRun) {
      const episodeId = randomUUID();
      pendingAudioEpisodeId = episodeId;
      // Made before its slot: it waits as 'scheduled' and lib/publish-due.ts
      // puts it out exactly at the slot.
      const slotStatus = autoStatus === "published" && Date.parse(scheduledRun.scheduledFor) > Date.now() ? "scheduled" : autoStatus;
      const storage = getStorage();
      const audioPath = storage.url(episodeId);
      await sql`
        insert into episodes
          (id, show_id, title, script, show_notes, duration_seconds, byte_size, audio_content_type, status, scheduled_for)
        values
          (${episodeId}, ${showId}, ${result.title}, ${result.script}, ${result.show_notes},
           ${duration}, ${byteSize}, ${tts.contentType}, 'draft', ${scheduledRun.scheduledFor})
      `;
      await storage.put(episodeId, tts.audio, tts.contentType);
      const results = await getSql().transaction((tx) => [
        tx`
          update episodes set audio_url = ${audioPath}, status = ${slotStatus}, published_at = case when ${slotStatus} = 'published' then strftime('%Y-%m-%dT%H:%M:%fZ','now') end
          where id = ${episodeId} returning *
        `,
        tx`
          update runs set
            status = 'done', episode_id = ${episodeId}, model = ${model},
            tts_provider = ${tts.provider}, cost_cents = ${costCents}, error = ${checkNote},
            script_qa = ${qaJson}, fact_check = ${fcJson}, reputation_check = ${repJson},
            next_attempt_at = null, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
          where id = ${runId} and status = 'running'
        `,
        tx`
          update shows set next_run_at = ${nextSlotIso(show, scheduledRun.scheduledFor)}
          where id = ${showId} and next_run_at = ${scheduledRun.scheduledFor}
        `,
      ]);
      const published = (results[0] as Episode[])[0];
      if (!published) {
        // The show (and so this episode) was deleted while audio uploaded.
        await storage.delete(episodeId);
        throw new Error(SHOW_DELETED_MID_RUN);
      }
      await runBuiltInCrew(show.fact_check_council, published.id, lastRoundBy);
      return finish({ episode: published, runId, scriptQa });
    }

    const storage = getStorage();
    // Regeneration updates the same row, so the audio URL (and the id RSS
    // listeners already have) never changes. Only new episodes get cleaned up
    // if the voice step fails partway through.
    const episodeRows = target
      ? (await sql`
          update episodes set
            title = ${result.title}, script = ${result.script},
            show_notes = ${result.show_notes}, duration_seconds = ${duration},
            byte_size = ${byteSize}, audio_content_type = ${tts.contentType},
            status = 'draft', published_at = null
          where id = ${target.episodeId}
          returning *
        `) as Episode[]
      : (await sql`
          insert into episodes
            (show_id, title, script, show_notes, duration_seconds, byte_size, audio_content_type, status)
          values
            (${showId}, ${result.title}, ${result.script}, ${result.show_notes},
             ${duration}, ${byteSize}, ${tts.contentType}, 'draft')
          returning *
        `) as Episode[];
    const episode = episodeRows[0];
    if (!target) pendingAudioEpisodeId = episode.id;

    const audioPath = storage.url(episode.id);
    await storage.put(episode.id, tts.audio, tts.contentType);
    const publishedRows = (await sql`
      update episodes set audio_url = ${audioPath}, status = ${autoStatus}, published_at = case when ${autoStatus} = 'published' then strftime('%Y-%m-%dT%H:%M:%fZ','now') end
      where id = ${episode.id} returning id
    `) as { id: string }[];
    if (!publishedRows[0]) {
      // The show (and so this episode) was deleted while audio uploaded.
      await storage.delete(episode.id);
      throw new Error(SHOW_DELETED_MID_RUN);
    }
    episode.audio_url = audioPath;

    await sql`
      update runs set
        status = 'done',
        episode_id = ${episode.id},
        model = ${model},
        tts_provider = ${tts.provider},
        cost_cents = ${costCents},
        error = ${checkNote},
        script_qa = ${qaJson}, fact_check = ${fcJson}, reputation_check = ${repJson},
        finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${runId}
    `;

    await runBuiltInCrew(show.fact_check_council, episode.id, lastRoundBy);
    return finish({ episode, runId, scriptQa });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (pendingAudioEpisodeId) {
      await sql`delete from episodes where id = ${pendingAudioEpisodeId} and status = 'draft'`;
    }
    if (scheduledRun) {
      const failed = (await sql`
        update runs set
          status = 'failed', error = ${message}, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
          next_attempt_at = case
            when attempt_count < ${MAX_SCHEDULED_ATTEMPTS}
              then strftime('%Y-%m-%dT%H:%M:%fZ','now', '+' || (1 << (attempt_count - 1)) || ' minutes')
            else null
          end
        where id = ${runId} and status = 'running'
        returning attempt_count
      `) as { attempt_count: number }[];
      if (failed[0] && failed[0].attempt_count >= MAX_SCHEDULED_ATTEMPTS) {
        await advanceShowSlot(sql, showId, scheduledRun.scheduledFor);
      }
    } else {
      await sql`
        update runs set status = 'failed', error = ${message}, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        -- Not when it was cancelled, or a message that came twice already wrote it.
        where id = ${runId} and status <> 'cancelled' and (${scriptSaved} or model is null)
      `;
    }
    throw err;
  }
}

/** Opted-in shows get the built-in fact check crew as soon as the script is
 * saved. A pass lets it be read aloud and published; any failure leaves it a
 * draft with no audio for the owner. It
 * never fails the run: the script is already saved. */
async function runBuiltInCrew(optedIn: boolean | null | undefined, episodeId: string, lastRoundBy: number): Promise<void> {
  if (!optedIn) return;
  try {
    const outcome = await runCrewForEpisode(sql, episodeId, null, { decider: true, correct: true, lastRoundBy });
    if (!outcome.ok) console.warn(`[fact-check-crew] ${episodeId}: ${outcome.reason}`);
  } catch (err) {
    console.error(`[fact-check-crew] ${episodeId}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
