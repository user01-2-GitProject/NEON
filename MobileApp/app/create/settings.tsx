import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { absoluteUrl, creatorApi, type CloneVoice } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { ABOUT_MAX, HOSTS, TITLE_MAX } from "../../lib/creator";
import { displayFont } from "../../lib/fonts";
import { pickEpisodeArt } from "../../lib/pick-art";
import {
  applySettings,
  CADENCE_CHOICES,
  lengthChoices,
  settingsError,
  settingsFromSpec,
  voiceLabel,
  type ShowSettings,
  type ShowSpec,
} from "../../lib/show-settings";
import { useTheme } from "../../lib/theme-context";
import { useVoiceSample } from "../../lib/useVoiceSample";

const OFFERED = ["manual", "daily", "weekdays", "weekly"];

// Show settings: change a show after it's made. Name, what it's about, the
// host's name and voice, the schedule, the length and the cover. Saves the
// same setup the website edits; anything not on this screen stays as it was.
export default function ShowSettingsScreen() {
  const { colors: c } = useTheme();
  const { token } = useAuth();
  const sample = useVoiceSample(token);
  const router = useRouter();
  const { showId, coverUrl } = useLocalSearchParams<{ showId: string; coverUrl?: string }>();
  const [spec, setSpec] = useState<ShowSpec | null>(null);
  const [s, setS] = useState<ShowSettings | null>(null);
  const [cover, setCover] = useState<string | null>(coverUrl || null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [clones, setClones] = useState<CloneVoice[]>([]);

  useEffect(() => {
    if (!token || !showId) return;
    let live = true;
    creatorApi
      .spec(token, showId)
      .then((loaded) => {
        if (!live) return;
        setSpec(loaded);
        setS(settingsFromSpec(loaded));
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "Couldn't load the show."));
    // Cloned voices are optional: a show without any (or an older server) just shows the free hosts.
    creatorApi
      .voices(token, showId)
      .then((v) => live && setClones(v))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [token, showId]);

  const set = (patch: Partial<ShowSettings>) => {
    setNote(null);
    setS((cur) => (cur ? { ...cur, ...patch } : cur));
  };
  const setHost = (i: number, patch: Partial<ShowSettings["hosts"][number]>) =>
    setS((cur) => (cur ? { ...cur, hosts: cur.hosts.map((h, j) => (j === i ? { ...h, ...patch } : h)) } : cur));

  async function save() {
    if (!token || !showId || !spec || !s) return;
    const problem = settingsError(s);
    setError(problem);
    setNote(null);
    if (problem) return;
    setSaving(true);
    try {
      const next = applySettings(spec, s);
      await creatorApi.saveSpec(token, showId, next);
      setSpec(next);
      setNote("Saved. New episodes use these settings.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function changeCover(remove: boolean) {
    if (!token || !showId) return;
    setError(null);
    setNote(null);
    try {
      if (remove) {
        setCoverBusy(true);
        await creatorApi.removeShowCover(token, showId);
        setCover(null);
        setNote("Back to the free cover made from the show's name.");
        return;
      }
      const uri = await pickEpisodeArt();
      if (!uri) return;
      setCoverBusy(true);
      setCover(await creatorApi.showCover(token, showId, uri));
      setNote("New cover saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change the cover.");
    } finally {
      setCoverBusy(false);
    }
  }

  const input = [styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }];
  const chip = (active: boolean) => [styles.chip, { borderColor: active ? c.accent : c.border, backgroundColor: active ? c.card : "transparent" }];
  const chipText = (active: boolean) => ({ color: active ? c.accent : c.text, fontWeight: active ? ("700" as const) : ("500" as const) });

  if (!s || !spec) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        {error ? <Text style={{ color: c.danger, textAlign: "center" }}>{error}</Text> : <ActivityIndicator color={c.accent} />}
      </View>
    );
  }

  const cadences = CADENCE_CHOICES.filter((k) => OFFERED.includes(k.id) || k.id === s.cadence);
  const uploadedCover = !!cover && /\/art\/[^?]+\?u=|^file:|^blob:|^data:/.test(cover);

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Text style={[styles.title, { color: c.heading, fontFamily: displayFont }]}>Show settings</Text>

      <Text style={[styles.section, { color: c.heading }]}>Cover</Text>
      <View style={styles.coverRow}>
        {cover ? (
          <Image source={{ uri: absoluteUrl(cover) }} style={[styles.cover, { borderColor: c.border }]} accessibilityLabel="Show cover" />
        ) : (
          <View style={[styles.cover, { borderColor: c.border }]} />
        )}
        <View style={{ flex: 1, gap: 6, alignItems: "flex-start" }}>
          <Pressable onPress={() => void changeCover(false)} disabled={coverBusy} style={[styles.ghost, { borderColor: c.accent }]} accessibilityRole="button" accessibilityLabel="Change cover">
            {coverBusy ? <ActivityIndicator size="small" color={c.accent} /> : <Text style={{ color: c.accent, fontWeight: "700" }}>Change cover</Text>}
          </Pressable>
          {uploadedCover && !coverBusy ? (
            <Pressable onPress={() => void changeCover(true)} style={[styles.ghost, { borderColor: c.border }]} accessibilityRole="button" accessibilityLabel="Use free cover">
              <Text style={{ color: c.text, fontWeight: "600" }}>Use the free cover</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <Text style={[styles.section, { color: c.heading }]}>Name</Text>
      <TextInput value={s.title} onChangeText={(title) => set({ title })} maxLength={TITLE_MAX + 20} style={input} accessibilityLabel="Show name" />

      <Text style={[styles.section, { color: c.heading }]}>What it's about</Text>
      <TextInput
        value={s.about}
        onChangeText={(about) => set({ about })}
        multiline
        maxLength={ABOUT_MAX}
        style={[...input, styles.multiline]}
        accessibilityLabel="What it's about"
      />

      {s.hosts.map((h, i) => {
        const preset = HOSTS.some((p) => p.voice === h.voice) || clones.some((v) => v.voice === h.voice);
        const clone = clones.find((v) => v.voice === h.voice);
        return (
          <View key={i} style={styles.group}>
            <Text style={[styles.section, { color: c.heading }]}>{s.hosts.length > 1 ? `Host ${i + 1}` : "Host"}</Text>
            <Text style={[styles.label, { color: c.muted }]}>Name on air</Text>
            <TextInput value={h.name} onChangeText={(name) => setHost(i, { name })} maxLength={40} style={input} accessibilityLabel={`Host ${i + 1} name`} />
            <Text style={[styles.label, { color: c.muted }]}>Voice (now: {voiceLabel(h.voice, clones)})</Text>
            <View style={styles.row}>
              {!preset ? (
                <View style={chip(true)}>
                  <Text style={chipText(true)}>Custom voice</Text>
                </View>
              ) : null}
              {clones.map((v) => (
                <Pressable
                  key={v.id}
                  onPress={() => setHost(i, { voice: v.voice })}
                  style={chip(h.voice === v.voice)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: h.voice === v.voice }}
                  accessibilityLabel={`Host ${i + 1} voice ${v.name}, cloned`}
                >
                  <Text style={chipText(h.voice === v.voice)}>{v.name} (cloned)</Text>
                </Pressable>
              ))}
              {HOSTS.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => setHost(i, { voice: p.voice })}
                  style={chip(h.voice === p.voice)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: h.voice === p.voice }}
                  accessibilityLabel={`Host ${i + 1} voice ${p.name}`}
                >
                  <Text style={chipText(h.voice === p.voice)}>{p.name}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[styles.hint, { color: c.muted }]}>{clone ? `${clone.name}'s own voice, cloned with their agreement.` : HOSTS.find((p) => p.voice === h.voice)?.blurb ?? "A voice set up on the website."}</Text>
            {sample.available && HOSTS.some((p) => p.voice === h.voice) ? (
              <Pressable
                onPress={() => void sample.hear(h.voice, h.name || voiceLabel(h.voice, clones))}
                style={chip(false)}
                accessibilityRole="button"
                accessibilityLabel={`Hear host ${i + 1} voice`}
              >
                <Text style={chipText(false)}>{sample.loading === h.voice ? "Loading…" : sample.playing === h.voice ? "■ Stop" : "▶ Hear this voice"}</Text>
              </Pressable>
            ) : null}
            {sample.error ? <Text style={[styles.hint, { color: c.muted }]}>{sample.error}</Text> : null}
          </View>
        );
      })}

      <Text style={[styles.section, { color: c.heading }]}>Schedule</Text>
      <View style={styles.group}>
        {cadences.map((k) => (
          <Pressable
            key={k.id}
            onPress={() => set({ cadence: k.id })}
            style={chip(s.cadence === k.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: s.cadence === k.id }}
            accessibilityLabel={k.label}
          >
            <Text style={chipText(s.cadence === k.id)}>{k.label}</Text>
          </Pressable>
        ))}
        {s.cadence !== "manual" ? (
          <>
            <Text style={[styles.label, { color: c.muted }]}>At what time? (24-hour, {spec.timezone || "UTC"})</Text>
            <TextInput
              value={s.time}
              onChangeText={(time) => set({ time })}
              placeholder="08:00"
              placeholderTextColor={c.muted}
              maxLength={5}
              keyboardType="numbers-and-punctuation"
              style={input}
              accessibilityLabel="Time"
            />
          </>
        ) : null}
      </View>

      <Text style={[styles.section, { color: c.heading }]}>Length</Text>
      <View style={styles.row}>
        {lengthChoices(s.minutes).map((m) => (
          <Pressable
            key={m}
            onPress={() => set({ minutes: m })}
            style={chip(s.minutes === m)}
            accessibilityRole="radio"
            accessibilityState={{ selected: s.minutes === m }}
            accessibilityLabel={`${m} minutes`}
          >
            <Text style={chipText(s.minutes === m)}>{m} min</Text>
          </Pressable>
        ))}
      </View>

      {error ? <Text style={[styles.msg, { color: c.danger }]} accessibilityLiveRegion="polite">{error}</Text> : null}
      {note ? <Text style={[styles.msg, { color: c.muted }]} accessibilityLiveRegion="polite">{note}</Text> : null}

      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} style={[styles.ghost, { borderColor: c.border }]} accessibilityRole="button" accessibilityLabel="Done">
          <Text style={{ color: c.text, fontWeight: "600" }}>Done</Text>
        </Pressable>
        <Pressable
          onPress={() => void save()}
          disabled={saving}
          style={[styles.primary, { backgroundColor: saving ? c.border : c.accent }]}
          accessibilityRole="button"
          accessibilityLabel="Save changes"
        >
          <Text style={{ color: c.onAccent, fontWeight: "700" }}>{saving ? "Saving…" : "Save changes"}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 10, paddingBottom: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  title: { fontSize: 24, fontWeight: "600", textAlign: "center", marginTop: 8 },
  section: { fontSize: 16, fontWeight: "700", marginTop: 10 },
  label: { fontSize: 13, marginTop: 4 },
  hint: { fontSize: 13 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  multiline: { minHeight: 110, textAlignVertical: "top" },
  group: { gap: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  coverRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  cover: { width: 96, height: 96, borderRadius: 10, borderWidth: 1 },
  msg: { fontSize: 14, textAlign: "center" },
  nav: { flexDirection: "row", justifyContent: "space-between", marginTop: 12 },
  ghost: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, borderWidth: 1, minHeight: 40, justifyContent: "center" },
  primary: { paddingHorizontal: 22, paddingVertical: 11, borderRadius: 999 },
});
