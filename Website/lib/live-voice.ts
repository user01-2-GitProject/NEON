import { sql } from "@/lib/db";
import { applyPronunciations } from "@/lib/pronounce";
import { getStorage, type StorageProvider } from "@/lib/storage";
import { synthesize } from "@/lib/tts";
import { resolveTtsConfig } from "@/lib/settings";
import { withRequestTimeout } from "@/lib/request-timeout";
import { DEFAULT_EDGE_VOICE } from "@/lib/voices";
import type { Pronunciation } from "@/lib/types";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
type SpeakDeps = {
  db: SqlFn;
  storage: Pick<StorageProvider, "putLiveTurn">;
  speak: typeof synthesize;
  defaultVoice: () => Promise<string>;
};

const defaults: SpeakDeps = {
  db: sql,
  storage: getStorage(),
  speak: synthesize,
  defaultVoice: async () => {
    const config = await resolveTtsConfig();
    if (config.provider === "edge") return `edge:${DEFAULT_EDGE_VOICE}`;
    // AssemblyAI voices are named "assemblyai:<slug>"; the bare slug would be
    // read as an OpenAI voice name.
    if (config.provider === "assemblyai") return `assemblyai:${config.assemblyAiVoice}`;
    return config.openAiVoice;
  },
};

export async function speakTurn(turnId: string, deps: SpeakDeps = defaults): Promise<boolean> {
  let row: { session_id: string; show_id: string | null; text: string; audio_status: string; voice_user_id?: string | null; is_channel?: boolean; display_name?: string; participant_voice: string | null; show_voice: string | null } | undefined;
  try {
    const rows = (await deps.db`
      select t.session_id, s.show_id, s.is_channel,
        case when s.is_channel then p.user_id else coalesce(sh.user_id, s.created_by, p.user_id) end as voice_user_id,
        case when p.role = 'host' and p.kind = 'agent' and p.user_id is null and p.via = 'browser' then p.display_name end as display_name, t.text, t.audio_status, p.voice as participant_voice, sh.voice_id as show_voice
      from live_turns t
      join live_participants p on p.id = t.participant_id
      join live_sessions s on s.id = t.session_id
      left join shows sh on sh.id = s.show_id
      where t.id = ${turnId} and t.kind = 'speech'
    `) as typeof row[];
    row = rows[0];
    if (!row) return false;
    if (row.audio_status === "ready") return true;

    const live = row.is_channel && row.display_name
      ? await (await import("@/lib/live-providers")).liveVoice(row.display_name)
      : null;
    const voice = live?.voice || row.participant_voice || row.show_voice || (row.voice_user_id ? `edge:${DEFAULT_EDGE_VOICE}` : await deps.defaultVoice());
    const rules = row.show_id
      ? await deps.db`select * from show_pronunciations where show_id = ${row.show_id} order by created_at asc` as Pronunciation[]
      : [];
    const audio = await withRequestTimeout("Live voice synthesis", () => deps.speak(applyPronunciations(row!.text, rules), voice, null, { userId: row!.voice_user_id, showId: row!.show_id, standIn: true, ...(live?.apiKey ? {liveOpenAiKey:live.apiKey} : {}) }));
    await withRequestTimeout("Live voice storage", () => deps.storage.putLiveTurn(turnId, audio.audio, audio.contentType));
    await deps.db`
      update live_turns set audio_status = 'ready', audio_url = ${`/api/live/turns/${turnId}/audio`},
        audio_byte_size = ${audio.audio.length}, voice = ${voice}
      where id = ${turnId} and audio_status in ('pending', 'failed')
    `;
    return true;
  } catch (err) {
    console.error(`[live-voice] ${turnId}: ${err instanceof Error ? err.name : "voice failure"}`);
    try {
      await deps.db`update live_turns set audio_status = 'failed' where id = ${turnId} and audio_status <> 'ready'`;
    } catch (recordErr) {
      console.error(`[live-voice] failed to record failure for ${turnId}: ${recordErr instanceof Error ? recordErr.message : String(recordErr)}`);
    }
    return false;
  }
}
