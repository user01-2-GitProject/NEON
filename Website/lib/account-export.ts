// "Download your data": everything NEON keeps about one person, as one JSON
// file. Never keys, token hashes or codes. Episodes go out a few at a time, so
// a long history doesn't have to fit in the Worker's memory.
type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
const PAGE = 25;

export async function* exportAccount(db: SqlFn, userId: string, email: string): AsyncGenerator<string> {
  const rows = async (q: Promise<unknown>) => (await q) as Record<string, unknown>[];
  const part = (name: string, value: unknown) => `,\n${JSON.stringify(name)}: ${JSON.stringify(value)}`;

  yield `{"exported_at": ${JSON.stringify(new Date().toISOString())}`;
  yield part("account", (await rows(db`
    select id, email, display_name, username, timezone, notifications_off, membership, membership_since, voice_limit_cents, created_at
    from users where id = ${userId}`))[0] ?? null);
  const [photo] = await rows(db`select content_type, data, updated_at from user_avatars where user_id = ${userId}`);
  yield part("photo", photo ? { content_type: photo.content_type, updated_at: photo.updated_at, base64: Buffer.from(photo.data as Uint8Array).toString("base64") } : null);
  yield part("following", await rows(db`
    select s.show_id, sh.title, s.created_at from subscriptions s left join shows sh on sh.id = s.show_id where s.subscriber_email = ${email}`));
  yield part("email_list", await rows(db`select status, source, consent_text, opted_in_at, opted_out_at from email_list where email = ${email}`));
  yield part("devices_and_keys", await rows(db`select label, scope, created_at, last_used_at, revoked_at from api_tokens where created_by = ${userId}`));
  yield part("phones", await rows(db`select device_id, created_at, updated_at, revoked_at from push_tokens where user_id = ${userId}`));
  yield part("saved_voice_keys", await rows(db`select provider, created_at from member_voice_keys where user_id = ${userId}`));
  yield part("plans", {
    website: await rows(db`select plan, tier, status, period_end, ends_at, created_at from stripe_subscriptions where user_id = ${userId}`),
    google_play: await rows(db`select product_id, state, expires_at, auto_renewing, created_at from play_subscriptions where user_id = ${userId}`),
  });
  yield part("voice_credit", await rows(db`select kind, micros, service, characters, created_at from voice_credit where user_id = ${userId}`));
  yield part("episode_use", await rows(db`select kind, day, minutes, voice_minutes, created_at from generation_charges where user_id = ${userId}`));
  yield part("donated_voices", await rows(db`select status, credit, sound, limits, donated_at, ended_at, created_at from voice_donations where user_id = ${userId}`));
  yield part("donation_agreements", await rows(db`select signed_name, state, version, wording, signed_at, ended_at from donation_agreements where user_id = ${userId}`));
  yield part("forum_threads", await rows(db`select id, category, title, body, created_at from forum_threads where user_id = ${userId}`));
  yield part("forum_replies", await rows(db`select thread_id, body, created_at from forum_replies where user_id = ${userId}`));
  yield part("live_chat", await rows(db`select display_name, body, created_at from live_chat_messages where user_id = ${userId}`));
  yield part("shows", await rows(db`
    select id, title, description, hosts, style_guide, cadence, schedule_time, timezone, target_minutes, is_public, created_at
    from shows where user_id = ${userId}`));
  yield part("show_notes_you_added", await rows(db`
    select b.show_id, b.filename, b.content_md, b.uploaded_at from show_briefings b join shows s on s.id = b.show_id where s.user_id = ${userId}`));

  yield `,\n"episodes": [`;
  let after = "";
  for (let first = true; ; ) {
    const page = await rows(db`
      select e.id, e.show_id, e.title, e.status, e.script, e.show_notes, e.audio_url, e.duration_seconds, e.published_at, e.created_at
      from episodes e join shows s on s.id = e.show_id
      where s.user_id = ${userId} and e.id > ${after} order by e.id limit ${PAGE}`);
    for (const e of page) {
      yield `${first ? "" : ","}\n${JSON.stringify(e)}`;
      first = false;
    }
    if (page.length < PAGE) break;
    after = String(page[page.length - 1].id);
  }
  yield `]}\n`;
}
