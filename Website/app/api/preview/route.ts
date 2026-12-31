import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { completeText } from "@/lib/claude";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { friendlyGenerateError, sanitizeError } from "@/lib/errors";
import { checkGeneration } from "@/lib/limits";
import { liveMemberships, ownKeyServices } from "@/lib/membership";
import { FREE_RESOURCES, withResources } from "@/lib/resources";
import {
  MAX_PREVIEW_CHARS,
  PREVIEWS_PER_DAY,
  PREVIEW_MAX_TOKENS,
  cleanPreviewScript,
  previewPrompt,
  takePreview,
} from "@/lib/preview";
import { KokoroClosedError } from "@/lib/kokoro";
import { voiceSample } from "@/lib/machine-jobs";
import { voiceSource } from "@/lib/voices";
import { MachineVoiceError, synthesize } from "@/lib/tts";
import { isCloneVoice } from "@/lib/voice-clones";
import { BRIEF_EDIT_KEY, EMPTY_WIZARD, brandedTitle, wizardBrief, type WizardDraft } from "@/lib/wizard-steps";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST /api/preview
//   { draft: WizardDraft, host_name?: string, voice?: string, script?: string }
// -> { script, audio_base64, content_type }
//
// The wizard's "Hear your show" step. Writes a ~30-second opening from the
// draft answers and reads it in the picked voice. Sending back the `script`
// from an earlier preview skips the writer and only re-voices it, which is how
// the voice picker stays cheap. Nothing is saved.
export async function POST(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in to hear a preview." }, { status: 401 });
  const isOwner = caller.role === "owner" && caller.ownerApproved;
  const memberships = isOwner ? null : await liveMemberships();

  let body: { draft?: unknown; host_name?: unknown; voice?: unknown; script?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "That request didn't come through right. Try again." }, { status: 400 });
  }

  const voice = typeof body.voice === "string" ? body.voice.trim().slice(0, 100) : "";
  // A cloned voice is a real person's: it's heard only from its own show
  // (Voices panel, owner only), never through this open preview.
  if (isCloneVoice(voice)) {
    return NextResponse.json({ error: "Hear a cloned voice from its show's Voices panel." }, { status: 400 });
  }
  const hostName = typeof body.host_name === "string" && body.host_name.trim() ? body.host_name.trim().slice(0, 60) : "your host";
  const given = typeof body.script === "string" ? cleanPreviewScript(body.script) : "";

  // A voice that NEON's own machines read has one sample, already made, so
  // hearing it costs nothing.
  const sample = voiceSource(voice) === "pocket" ? await voiceSample(sql, voice) : null;
  const heard = (script: string) =>
    sample && NextResponse.json({ script, audio_base64: sample.bytes.toString("base64"), content_type: sample.contentType });
  const ready = given && heard(given);
  if (ready) return ready;

  // Guardrails for non-owners: none once the day's episode budget is gone,
  // and PREVIEWS_PER_DAY fresh previews a day.
  if (!isOwner) {
    // With one free episode a day, having made it mustn't stop a preview.
    const decision = memberships ? ({ allowed: true } as const) : await checkGeneration(sql, { userId: caller.userId, isOwner: false });
    if (!decision.allowed) return NextResponse.json({ error: decision.reason }, { status: 429 });
    if (!(await takePreview(sql, caller.userId))) {
      return NextResponse.json(
        { error: `You've heard today's ${PREVIEWS_PER_DAY} previews. You can still create the show, or try again tomorrow.` },
        { status: 429 },
      );
    }
  }

  let script = given;
  if (!script) {
    try {
      const raw = (body.draft && typeof body.draft === "object" ? body.draft : {}) as Partial<WizardDraft>;
      const draft: WizardDraft = {
        ...EMPTY_WIZARD,
        title: typeof raw.title === "string" ? raw.title.slice(0, 200) : "",
        host_count: raw.host_count === 2 ? 2 : 1,
        format: typeof raw.format === "string" ? raw.format.slice(0, 40) : "",
        answers: raw.answers && typeof raw.answers === "object"
          ? Object.fromEntries(
              Object.entries(raw.answers as Record<string, unknown>)
                .filter(([, v]) => typeof v === "string")
                // The edited show plan can be longer than one answer.
                .map(([k, v]) => [k.slice(0, 60), (v as string).slice(0, k === BRIEF_EDIT_KEY ? 20000 : 5000)]),
            )
          : {},
      };
      const { system, user } = previewPrompt({
        showTitle: brandedTitle(draft.title || "Your new show"),
        hostName,
        brief: wizardBrief(draft),
      });
      // A member's preview is free, so it is made on free models too.
      const out = await withResources(memberships ? { ...FREE_RESOURCES, freeModels: memberships.freeModels } : undefined, () => completeText({ system, user, maxTokens: PREVIEW_MAX_TOKENS }));
      script = cleanPreviewScript(out.text);
    } catch (err) {
      sanitizeError(err, "preview script");
      const { message, status } = friendlyGenerateError(err);
      const msg = /couldn't write this episode/.test(message)
        ? "We couldn't write the preview just now. Try again in a minute."
        : message;
      return NextResponse.json({ error: msg }, { status });
    }
  }
  if (!script) return NextResponse.json({ error: "The writer came back empty. Try again." }, { status: 502 });

  try {
    const played = heard(script);
    if (played) return played;
    const tts = await withResources(memberships ? { ...FREE_RESOURCES, ownKeys: ownKeyServices(memberships) } : undefined, () =>
      synthesize(script.slice(0, MAX_PREVIEW_CHARS), voice || null, null, { userId: caller.userId }));
    return NextResponse.json({
      script,
      audio_base64: tts.audio.toString("base64"),
      content_type: tts.contentType,
    });
  } catch (err) {
    sanitizeError(err, "preview voice");
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.startsWith("That voice comes with NEON Glow.")) return NextResponse.json({ error: raw, script }, { status: 403 });
    const error = /^No OpenAI voice key/.test(raw)
      ? "There's no voice key yet. An owner can add one under Settings → Voice, or pick a free voice."
      : /^No Fish Audio key/.test(raw) || err instanceof KokoroClosedError || err instanceof MachineVoiceError
        ? raw
        : "That voice didn't work just now. Try another voice, or try again in a minute.";
    // The script is sent back so trying another voice doesn't pay for it again.
    return NextResponse.json({ error, script }, { status: 502 });
  }
}
