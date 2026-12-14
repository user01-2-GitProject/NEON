import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { creatorApi } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import {
  ABOUT_MAX,
  AUDIENCE_MAX,
  buildSpec,
  CADENCES,
  cleanTitle,
  draftHasContent,
  EMPTY_DRAFT,
  HOSTS,
  KINDS,
  LENGTHS,
  savedTimeLabel,
  STEPS,
  stepError,
  TITLE_MAX,
  withKind,
  type CreatorDraft,
} from "../../lib/creator";
import { clearDraft, loadDraft, saveDraft } from "../../lib/draft-store";
import { displayFont } from "../../lib/fonts";
import { useTheme } from "../../lib/theme-context";
import { useVoiceSample } from "../../lib/useVoiceSample";

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

// The in-app show creator: one question per screen, then a review screen
// with "Make the first episode now". Same spec as the website's wizard.
export default function NewShow() {
  const { token } = useAuth();
  return token ? <NewShowSession token={token} /> : null;
}

function NewShowSession({ token }: { token: string }) {
  const sample = useVoiceSample(token);
  const { colors: c } = useTheme();
  const router = useRouter();
  const [draft, setDraft] = useState<CreatorDraft>(EMPTY_DRAFT);
  const [index, setIndex] = useState(0); // STEPS.length = review
  const [hostTouched, setHostTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Saving: the draft is kept on the phone as you go (and on every Save tap),
  // and picked back up the next time the creator opens.
  const [loaded, setLoaded] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const finished = useRef(false);

  useEffect(() => {
    let live = true;
    void loadDraft(token).then((saved) => {
      if (!live) return;
      if (saved) {
        setDraft(saved.draft);
        setIndex(saved.index);
        setHostTouched(saved.hostTouched);
        setSavedAt(saved.savedAt);
        setResumed(true);
      }
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [token]);

  // Autosave a moment after each change, so closing the app loses nothing.
  useEffect(() => {
    if (!loaded || finished.current || !draftHasContent(draft)) return;
    const timer = setTimeout(() => {
      if (finished.current) return;
      saveDraft(token, { draft, index, hostTouched })
        .then((s) => setSavedAt(s.savedAt))
        .catch(() => {});
    }, 800);
    return () => clearTimeout(timer);
  }, [draft, index, hostTouched, loaded, token]);

  async function saveNow(exit: boolean) {
    setSaveNote(null);
    if (!draftHasContent(draft)) {
      setSaveNote("Type a show name first, then save.");
      return;
    }
    try {
      const s = await saveDraft(token, { draft, index, hostTouched });
      setSavedAt(s.savedAt);
      setSaveNote(exit ? null : "Draft saved. Pick it up any time from the Create tab.");
      if (exit) router.back();
    } catch {
      setSaveNote("Couldn't save the draft on this phone. Try again.");
    }
  }

  async function startOver() {
    await clearDraft(token);
    setDraft(EMPTY_DRAFT);
    setIndex(0);
    setHostTouched(false);
    setSavedAt(null);
    setResumed(false);
    setSaveNote(null);
    setError(null);
  }

  const reviewing = index >= STEPS.length;
  const step = STEPS[Math.min(index, STEPS.length - 1)];
  const set = (patch: Partial<CreatorDraft>) => setDraft((d) => ({ ...d, ...patch }));

  function next() {
    const problem = stepError(step.id, draft);
    setError(problem);
    if (!problem) setIndex((i) => i + 1);
  }
  function back() {
    setError(null);
    if (index === 0) router.back();
    else setIndex((i) => i - 1);
  }

  async function create() {
    if (!token) return;
    for (const s of STEPS) {
      const problem = stepError(s.id, draft);
      if (problem) {
        setIndex(STEPS.indexOf(s));
        setError(problem);
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      const show = await creatorApi.createShow(token, buildSpec(draft, deviceTimeZone()));
      // The show exists now, so the draft has done its job.
      finished.current = true;
      await clearDraft(token);
      if (draft.generateNow) {
        try {
          const { runId } = await creatorApi.generate(token, show.id);
          router.replace({ pathname: "/create/progress", params: { runId, showId: show.id, title: show.title } });
          return;
        } catch (e) {
          // The show exists; say why the first episode didn't start and go back to the list.
          setError(`Your show is saved, but the first episode didn't start: ${e instanceof Error ? e.message : "try again"}`);
          setBusy(false);
          return;
        }
      }
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't make the show");
      setBusy(false);
    }
  }

  const input = [styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }];
  const chip = (active: boolean) => [styles.chip, { borderColor: active ? c.accent : c.border, backgroundColor: active ? c.card : "transparent" }];
  const chipText = (active: boolean) => ({ color: active ? c.accent : c.text, fontWeight: active ? ("700" as const) : ("500" as const) });

  function renderStep() {
    switch (step.id) {
      case "title":
        return (
          <TextInput
            value={draft.title}
            onChangeText={(title) => set({ title })}
            placeholder="e.g. Sunday Morning Markets"
            placeholderTextColor={c.muted}
            maxLength={TITLE_MAX + 20}
            style={input}
            accessibilityLabel="Show name"
            autoFocus
            returnKeyType="next"
            onSubmitEditing={next}
          />
        );
      case "kind":
        return (
          <View style={styles.choices}>
            {KINDS.map((k) => (
              <Pressable
                key={k.id}
                onPress={() => setDraft((d) => withKind(d, k.id, hostTouched))}
                style={chip(draft.kind === k.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: draft.kind === k.id }}
                accessibilityLabel={k.label}
              >
                <Text style={chipText(draft.kind === k.id)}>{k.label}</Text>
                <Text style={[styles.hint, { color: c.muted }]}>{k.blurb}</Text>
              </Pressable>
            ))}
          </View>
        );
      case "about":
        return (
          <TextInput
            value={draft.about}
            onChangeText={(about) => set({ about })}
            placeholder="e.g. A daily rundown of what moved the stock market, without the jargon."
            placeholderTextColor={c.muted}
            multiline
            maxLength={ABOUT_MAX}
            style={[...input, styles.multiline]}
            accessibilityLabel="What it's about"
          />
        );
      case "audience":
        return (
          <TextInput
            value={draft.audience}
            onChangeText={(audience) => set({ audience })}
            placeholder="e.g. Casual investors who don't watch the market all day"
            placeholderTextColor={c.muted}
            maxLength={AUDIENCE_MAX}
            style={input}
            accessibilityLabel="Who it's for"
          />
        );
      case "host":
        return (
          <View style={styles.choices}>
            {HOSTS.map((h) => (
              <View key={h.id} style={styles.hostRow}>
              <Pressable
                onPress={() => {
                  setHostTouched(true);
                  set({ host: h.id });
                }}
                style={[chip(draft.host === h.id), styles.grow]}
                accessibilityRole="radio"
                accessibilityState={{ selected: draft.host === h.id }}
                accessibilityLabel={`Host ${h.name}`}
              >
                <Text style={chipText(draft.host === h.id)}>{h.name}</Text>
                <Text style={[styles.hint, { color: c.muted }]}>{h.blurb}</Text>
              </Pressable>
              {sample.available ? (
                <Pressable
                  onPress={() => void sample.hear(h.voice, h.name)}
                  style={chip(false)}
                  accessibilityRole="button"
                  accessibilityLabel={`Hear ${h.name}`}
                >
                  <Text style={chipText(false)}>{sample.loading === h.voice ? "Loading…" : sample.playing === h.voice ? "■ Stop" : "▶ Hear"}</Text>
                </Pressable>
              ) : null}
              </View>
            ))}
            {sample.error ? <Text style={[styles.hint, { color: c.muted }]}>{sample.error}</Text> : null}
            <Text style={[styles.label, { color: c.muted }]}>Name on air (optional)</Text>
            <TextInput
              value={draft.hostName}
              onChangeText={(hostName) => set({ hostName })}
              placeholder={HOSTS.find((h) => h.id === draft.host)?.name}
              placeholderTextColor={c.muted}
              maxLength={40}
              style={input}
              accessibilityLabel="Host name"
            />
          </View>
        );
      case "schedule":
        return (
          <View style={styles.choices}>
            {CADENCES.map((k) => (
              <Pressable
                key={k.id}
                onPress={() => set({ cadence: k.id })}
                style={chip(draft.cadence === k.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: draft.cadence === k.id }}
                accessibilityLabel={k.label}
              >
                <Text style={chipText(draft.cadence === k.id)}>{k.label}</Text>
              </Pressable>
            ))}
            {draft.cadence !== "manual" ? (
              <>
                <Text style={[styles.label, { color: c.muted }]}>At what time? (24-hour, {deviceTimeZone()})</Text>
                <TextInput
                  value={draft.time}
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
            <Text style={[styles.label, { color: c.muted }]}>About how long?</Text>
            <View style={styles.row}>
              {LENGTHS.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => set({ minutes: m })}
                  style={chip(draft.minutes === m)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: draft.minutes === m }}
                  accessibilityLabel={`${m} minutes`}
                >
                  <Text style={chipText(draft.minutes === m)}>{m} min</Text>
                </Pressable>
              ))}
            </View>
          </View>
        );
    }
  }

  const host = HOSTS.find((h) => h.id === draft.host);
  // Each row jumps back to its question (tap "Change").
  const summary: [string, string, number][] = [
    ["Name", cleanTitle(draft.title), 0],
    ["Kind", KINDS.find((k) => k.id === draft.kind)?.label ?? "", 1],
    ["About", draft.about.trim(), 2],
    ["For", draft.audience.trim() || "Anyone", 3],
    ["Host", draft.hostName.trim() && draft.hostName.trim() !== host?.name ? `${draft.hostName.trim()} (${host?.name}'s voice)` : (host?.name ?? ""), 4],
    ["New episodes", `${CADENCES.find((k) => k.id === draft.cadence)?.label}${draft.cadence !== "manual" ? ` at ${draft.time}` : ""}, about ${draft.minutes} min`, 5],
  ];

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Text style={[styles.progress, { color: c.muted }]} accessibilityLabel="Step">
        {reviewing ? "Check it over" : `Question ${index + 1} of ${STEPS.length}`}
      </Text>
      <View style={styles.dots}>
        {[...STEPS, null].map((_, i) => (
          <View key={i} style={[styles.dot, { backgroundColor: i <= index ? c.accent : c.border }]} />
        ))}
      </View>

      {resumed ? (
        <View style={[styles.banner, { borderColor: c.border, backgroundColor: c.card }]} accessibilityLabel="Saved draft">
          <Text style={{ color: c.text, flex: 1 }}>
            Picked up your saved draft{savedAt ? ` (saved ${savedTimeLabel(savedAt)})` : ""}.
          </Text>
          <Pressable onPress={() => void startOver()} disabled={busy} accessibilityRole="button" accessibilityLabel="Start over">
            <Text style={{ color: c.accent, fontWeight: "700" }}>Start over</Text>
          </Pressable>
        </View>
      ) : null}

      {reviewing ? (
        <>
          <Text style={[styles.question, { color: c.heading, fontFamily: displayFont }]}>Ready to make it?</Text>
          {summary.map(([k, v, at]) => (
            <View key={k} style={styles.summaryRow}>
              <View style={styles.summaryHead}>
                <Text style={[styles.summaryKey, { color: c.muted }]}>{k}</Text>
                <Pressable onPress={() => setIndex(at)} disabled={busy} accessibilityRole="button" accessibilityLabel={`Change ${k}`} hitSlop={8}>
                  <Text style={{ color: c.accent, fontWeight: "600", fontSize: 13 }}>Change</Text>
                </Pressable>
              </View>
              <Text style={[styles.summaryVal, { color: c.text }]}>{v}</Text>
            </View>
          ))}
          <View style={[styles.toggleRow, { borderColor: c.border }]}>
            <Text style={[styles.summaryVal, { color: c.text }]}>Make the first episode now</Text>
            <Switch
              value={draft.generateNow}
              onValueChange={(generateNow) => set({ generateNow })}
              accessibilityLabel="Make the first episode now"
            />
          </View>
        </>
      ) : (
        <>
          <Text style={[styles.question, { color: c.heading, fontFamily: displayFont }]}>{step.question}</Text>
          {step.help ? <Text style={[styles.hint, { color: c.muted }]}>{step.help}</Text> : null}
          {renderStep()}
        </>
      )}

      {error ? <Text style={[styles.error, { color: c.danger }]} accessibilityLiveRegion="polite">{error}</Text> : null}

      <View style={styles.nav}>
        <Pressable onPress={back} disabled={busy} style={[styles.ghost, { borderColor: c.border }]} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={{ color: c.text, fontWeight: "600" }}>Back</Text>
        </Pressable>
        {reviewing ? (
          <Pressable
            onPress={create}
            disabled={busy}
            style={[styles.primary, { backgroundColor: busy ? c.border : c.accent }]}
            accessibilityRole="button"
            accessibilityLabel="Create show"
          >
            <Text style={{ color: c.onAccent, fontWeight: "700" }}>{busy ? "Making it…" : "Create show"}</Text>
          </Pressable>
        ) : (
          <Pressable onPress={next} style={[styles.primary, { backgroundColor: c.accent }]} accessibilityRole="button" accessibilityLabel="Next">
            <Text style={{ color: c.onAccent, fontWeight: "700" }}>Next</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.saveRow}>
        <Pressable
          onPress={() => void saveNow(false)}
          disabled={busy}
          style={[styles.ghost, { borderColor: c.border }]}
          accessibilityRole="button"
          accessibilityLabel="Save draft"
        >
          <Text style={{ color: c.text, fontWeight: "600" }}>Save draft</Text>
        </Pressable>
        <Pressable
          onPress={() => void saveNow(true)}
          disabled={busy}
          style={[styles.ghost, { borderColor: c.border }]}
          accessibilityRole="button"
          accessibilityLabel="Save and finish later"
        >
          <Text style={{ color: c.text, fontWeight: "600" }}>{"Save & finish later"}</Text>
        </Pressable>
      </View>
      {saveNote ? (
        <Text style={[styles.hint, styles.center, { color: c.muted }]} accessibilityLiveRegion="polite">{saveNote}</Text>
      ) : savedAt ? (
        <Text style={[styles.hint, styles.center, { color: c.muted }]}>Saved {savedTimeLabel(savedAt)}</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12, paddingBottom: 48 },
  progress: { fontSize: 13, textAlign: "center" },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  question: { fontSize: 24, fontWeight: "600", marginTop: 8 },
  hint: { fontSize: 13 },
  label: { fontSize: 13, marginTop: 6 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  multiline: { minHeight: 110, textAlignVertical: "top" },
  choices: { gap: 8 },
  grow: { flex: 1 },
  hostRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  error: { fontSize: 14 },
  nav: { flexDirection: "row", justifyContent: "space-between", marginTop: 12 },
  ghost: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999, borderWidth: 1 },
  primary: { paddingHorizontal: 22, paddingVertical: 11, borderRadius: 999 },
  summaryRow: { gap: 2 },
  summaryHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summaryKey: { fontSize: 12, textTransform: "uppercase", letterSpacing: 1 },
  summaryVal: { fontSize: 15 },
  saveRow: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 10 },
  center: { textAlign: "center" },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 12 },
  toggleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, paddingTop: 12, marginTop: 6 },
});
