import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { EpisodeArtButton } from "../../components/EpisodeArtButton";
import { creatorApi, type MyShow } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { cleanTitle, confirmText, outOfEpisodes, savedTimeLabel, STEPS, type SavedDraft, type Usage } from "../../lib/creator";
import { clearDraft, loadDraft } from "../../lib/draft-store";
import { displayFont } from "../../lib/fonts";
import { usePlayer } from "../../lib/player";
import { useTheme } from "../../lib/theme-context";

const CADENCE_LABEL: Record<string, string> = {
  manual: "When you tap Generate",
  daily: "Every day",
  weekdays: "Weekdays",
  weekly: "Weekly",
  twice_daily: "Twice a day",
  twice_weekly: "Twice a week",
  days: "On set days",
};

// The Create tab: your own shows, "Generate now" with a confirm step, and the
// way into the six-question creator (app/create/new.tsx).
export default function Create() {
  const { token } = useAuth();
  return token ? <CreateSession token={token} /> : null;
}

function CreateSession({ token }: { token: string }) {
  const { colors: c } = useTheme();
  const router = useRouter();
  const { play } = usePlayer();
  const [shows, setShows] = useState<MyShow[] | null>(null);
  const [limit, setLimit] = useState<number | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [saved, setSaved] = useState<SavedDraft | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    void loadDraft(token).then(setSaved);
    setRefreshing(true);
    setError(null);
    try {
      const [mine, u] = await Promise.all([creatorApi.myShows(token), creatorApi.usage(token).catch(() => null)]);
      setShows(mine.shows);
      setLimit(mine.show_limit);
      setUsage(u);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setRefreshing(false);
    }
  }, [token]);

  // Reload whenever the tab comes back into view (after creating or generating).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function generate(show: MyShow) {
    if (!token) return;
    setStarting(true);
    setError(null);
    try {
      const { runId } = await creatorApi.generate(token, show.id);
      setConfirming(null);
      router.push({ pathname: "/create/progress", params: { runId, showId: show.id, title: show.title } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start the episode");
    } finally {
      setStarting(false);
    }
  }

  function playLatest(show: MyShow) {
    const ep = show.latest_episode;
    if (!ep?.audio_url) return;
    play({
      id: ep.id,
      title: ep.title,
      published_at: ep.published_at,
      show_id: show.id,
      show_title: show.title,
      rss_token: show.rss_token,
      audio_url: ep.audio_url,
      show_image_url: show.image_url,
      image_url: ep.image_url ?? null,
    });
  }

  const atLimit = limit != null && (shows?.length ?? 0) >= limit;

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.wrap}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={c.accent} />}
    >
      <Text style={[styles.title, { color: c.heading, fontFamily: displayFont }]}>Make your own show</Text>
      <Text style={[styles.body, { color: c.muted }]}>
        Answer six quick questions and NEON writes and records each episode for you.
      </Text>
      {saved ? (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.accent }]} accessibilityLabel="Unfinished show">
          <Text style={[styles.cardTitle, { color: c.heading }]}>Unfinished: {cleanTitle(saved.draft.title) || "Untitled show"}</Text>
          <Text style={[styles.small, { color: c.muted }]}>
            {saved.index >= STEPS.length ? "Ready to check over" : `Question ${saved.index + 1} of ${STEPS.length}`} · saved {savedTimeLabel(saved.savedAt)}
          </Text>
          <View style={styles.row}>
            <Pressable
              onPress={() => router.push("/create/new")}
              disabled={atLimit}
              style={[styles.small_btn, { backgroundColor: atLimit ? c.border : c.accent }]}
              accessibilityRole="button"
              accessibilityLabel="Continue draft"
            >
              <Text style={{ color: c.onAccent, fontWeight: "700" }}>Continue</Text>
            </Pressable>
            <Pressable
              onPress={() => void clearDraft(token).then(() => setSaved(null))}
              style={[styles.ghost, { borderColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Discard draft"
            >
              <Text style={{ color: c.text, fontWeight: "600" }}>Discard</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {/* One draft at a time: finish or discard it before starting another. */}
      {!saved ? (
        <Pressable
          onPress={() => router.push("/create/new")}
          disabled={atLimit}
          style={[styles.button, { backgroundColor: atLimit ? c.border : c.accent }]}
          accessibilityRole="button"
          accessibilityLabel="Make a new show"
        >
          <Text style={[styles.buttonText, { color: c.onAccent }]}>Make a new show</Text>
        </Pressable>
      ) : null}
      {limit != null ? (
        <Text style={[styles.small, { color: c.muted }]}>
          {atLimit
            ? `Free accounts can have ${limit} shows. You've made them all.`
            : `Free accounts can have ${limit} shows. ${limit - (shows?.length ?? 0)} left.`}
        </Text>
      ) : null}

      {error ? <Text style={[styles.error, { color: c.danger }]}>{error}</Text> : null}

      <Text style={[styles.section, { color: c.heading }]}>Your shows</Text>
      {shows === null && !error ? <ActivityIndicator color={c.accent} /> : null}
      {shows?.length === 0 ? (
        <Text style={[styles.body, { color: c.muted }]}>You haven't made a show yet.</Text>
      ) : null}
      {shows?.map((show) => {
        const run = show.latest_run;
        const busy = run?.status === "running" || (run?.status === "done" && !!run.episode_id && run.episode_id !== show.latest_episode?.id);
        return (
          <View key={show.id} style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]} accessibilityLabel={`Show ${show.title}`}>
            <Text style={[styles.cardTitle, { color: c.heading }]}>{show.title}</Text>
            {show.description ? <Text style={[styles.small, { color: c.muted }]}>{show.description}</Text> : null}
            <Text style={[styles.small, { color: c.muted }]}>
              New episodes: {CADENCE_LABEL[show.cadence] ?? show.cadence}
              {show.cadence !== "manual" ? ` at ${show.schedule_time}` : ""}
            </Text>
            {show.latest_episode ? (
              <Text style={[styles.small, { color: c.text }]}>Latest: {show.latest_episode.title}</Text>
            ) : null}
            {show.latest_episode && token ? (
              <EpisodeArtButton
                key={show.latest_episode.id}
                token={token}
                episodeId={show.latest_episode.id}
                imageUrl={show.latest_episode.image_url}
                fallbackUrl={show.image_url}
                onChange={(image_url) =>
                  setShows((list) =>
                    list?.map((s) => (s.id === show.id && s.latest_episode ? { ...s, latest_episode: { ...s.latest_episode, image_url } } : s)) ?? list,
                  )
                }
              />
            ) : null}
            {run?.status === "failed" && run.error ? (
              <Text style={[styles.small, { color: c.danger }]}>Last try failed: {run.error}</Text>
            ) : null}

            {confirming === show.id ? (
              <View style={[styles.confirm, { borderColor: c.hairline }]} accessibilityLabel="Confirm generate">
                <Text style={[styles.body, { color: c.text, textAlign: "left" }]}>{confirmText(usage)}</Text>
                <View style={styles.row}>
                  <Pressable
                    onPress={() => setConfirming(null)}
                    style={[styles.ghost, { borderColor: c.border }]}
                    accessibilityRole="button"
                    accessibilityLabel="Not now"
                  >
                    <Text style={{ color: c.text, fontWeight: "600" }}>Not now</Text>
                  </Pressable>
                  {!outOfEpisodes(usage) ? (
                    <Pressable
                      onPress={() => generate(show)}
                      disabled={starting}
                      style={[styles.small_btn, { backgroundColor: c.accent }]}
                      accessibilityRole="button"
                      accessibilityLabel="Yes, make it"
                    >
                      <Text style={{ color: c.onAccent, fontWeight: "700" }}>{starting ? "Starting…" : "Yes, make it"}</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : (
              <View style={styles.row}>
                {busy && run ? (
                  <Pressable
                    onPress={() => router.push({ pathname: "/create/progress", params: { runId: run.id, showId: show.id, title: show.title } })}
                    style={[styles.small_btn, { backgroundColor: c.accent }]}
                    accessibilityRole="button"
                    accessibilityLabel={`See progress for ${show.title}`}
                  >
                    <Text style={{ color: c.onAccent, fontWeight: "700" }}>Making an episode… see progress</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => setConfirming(show.id)}
                    style={[styles.small_btn, { backgroundColor: c.accent }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Generate now for ${show.title}`}
                  >
                    <Text style={{ color: c.onAccent, fontWeight: "700" }}>Generate now</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => router.push({ pathname: "/create/settings", params: { showId: show.id, coverUrl: show.image_url ?? "" } })}
                  style={[styles.ghost, { borderColor: c.border }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Settings for ${show.title}`}
                >
                  <Text style={{ color: c.text, fontWeight: "600" }}>Settings</Text>
                </Pressable>
                {show.latest_episode?.audio_url ? (
                  <Pressable
                    onPress={() => playLatest(show)}
                    style={[styles.ghost, { borderColor: c.border }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Play latest episode of ${show.title}`}
                  >
                    <Text style={{ color: c.text, fontWeight: "600" }}>Play latest</Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12, paddingBottom: 48 },
  title: { fontSize: 26, fontWeight: "600", textAlign: "center", marginTop: 8 },
  body: { textAlign: "center", fontSize: 15 },
  small: { fontSize: 13 },
  error: { textAlign: "center" },
  section: { fontSize: 18, fontWeight: "700", marginTop: 12 },
  button: { alignSelf: "center", paddingHorizontal: 22, paddingVertical: 12, borderRadius: 999 },
  buttonText: { fontWeight: "700", fontSize: 16 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  cardTitle: { fontSize: 17, fontWeight: "700" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  small_btn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  ghost: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1 },
  confirm: { borderTopWidth: 1, paddingTop: 10, marginTop: 6, gap: 6 },
});
