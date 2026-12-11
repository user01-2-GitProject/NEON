import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { EpisodeArtButton } from "../../components/EpisodeArtButton";
import { creatorApi } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { driveRun, type Stage } from "../../lib/creator";
import { displayFont } from "../../lib/fonts";
import { usePlayer } from "../../lib/player";
import { useTheme } from "../../lib/theme-context";

const STAGES: { id: "writing" | "recording" | "done"; label: string }[] = [
  { id: "writing", label: "Writing the script" },
  { id: "recording", label: "Recording the voice" },
  { id: "done", label: "Ready to play" },
];

// The server writes and records the episode. This screen shows progress.
export default function Progress() {
  const { colors: c } = useTheme();
  const { token } = useAuth();
  const router = useRouter();
  const { play } = usePlayer();
  const { runId, showId, title } = useLocalSearchParams<{ runId: string; showId: string; title?: string }>();
  const [stage, setStage] = useState<Stage>("writing");
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [episodeId, setEpisodeId] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const stopped = useRef(false);
  const cancelRequested = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [artUrl, setArtUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !runId) return;
    stopped.current = false;
    void driveRun(
      runId,
      { run: (id) => creatorApi.run(token, id), audio: (ep, id) => creatorApi.audio(token, ep, id) },
      {
        isCancelled: () => stopped.current,
        onStage: (s, n) => {
          setStage(s);
          if (n) setStep(n);
        },
      },
    ).then((result) => {
      if (cancelRequested.current) return; // cancel() reports the outcome
      if (stopped.current) return; // left the screen
      setStage(result.stage);
      if (result.stage === "done" || result.stage === "review") setEpisodeId(result.episodeId);
      if (result.stage === "failed") setError(result.error);
    });
    return () => {
      stopped.current = true;
    };
  }, [token, runId, attempt]);

  async function cancel() {
    if (!token || !runId) return;
    setCancelling(true);
    cancelRequested.current = true;
    stopped.current = true;
    let resume = false;
    try {
      const res = await creatorApi.cancel(token, runId);
      if (res.cancelled) setStage("cancelled");
      else resume = true; // It finished before the cancel landed: carry on.
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't cancel");
      resume = true;
    } finally {
      setCancelling(false);
      setConfirmCancel(false);
      cancelRequested.current = false;
      if (resume) setAttempt((n) => n + 1);
    }
  }

  async function listen() {
    if (!episodeId || !token) return;
    // The show list has the published episode's real title and audio link.
    const mine = await creatorApi.myShows(token).catch(() => null);
    const show = mine?.shows.find((s) => s.id === showId);
    const ep = show?.latest_episode?.id === episodeId ? show.latest_episode : null;
    if (mine && !ep) {
      setError("This episode is still a draft. Check the show’s episode list for its review status.");
      return;
    }
    play({
      id: episodeId,
      title: ep?.title ?? `${title ?? "Your show"}: new episode`,
      published_at: ep?.published_at ?? new Date().toISOString(),
      show_id: showId ?? "",
      show_title: show?.title ?? title ?? "Your show",
      rss_token: show?.rss_token ?? "",
      audio_url: ep?.audio_url ?? `/api/episodes/${encodeURIComponent(episodeId)}/audio`,
      show_image_url: show?.image_url ?? null,
      image_url: artUrl ?? ep?.image_url ?? null,
    });
    router.push("/player");
  }

  const order = ["writing", "recording", "done"];
  const at = order.indexOf(stage);
  const working = stage === "writing" || stage === "recording";

  return (
    <View style={[styles.wrap, { backgroundColor: c.bg }]}>
      <Text style={[styles.title, { color: c.heading, fontFamily: displayFont }]}>{title ?? "Your show"}</Text>
      <Text style={[styles.sub, { color: c.muted }]}>
        {stage === "done"
          ? "Your episode is ready."
          : stage === "review"
            ? "Recording finished. This episode is a draft pending review. See Fact-check notes on the NEON website."
            : stage === "cancelled"
            ? "Cancelled. Nothing was published and it doesn't count toward today's episodes."
            : stage === "failed"
              ? "This one didn't work."
              : "NEON is making your episode. You can keep browsing while it works."}
      </Text>

      <View style={styles.list} accessibilityLabel="Progress">
        {STAGES.map((s, i) => {
          const done = at > i || stage === "done" || (stage === "review" && s.id !== "done");
          const current = at === i && working;
          return (
            <View key={s.id} style={styles.stageRow}>
              <View style={[styles.bullet, { borderColor: done || current ? c.accent : c.border, backgroundColor: done ? c.accent : "transparent" }]} />
              <Text style={{ color: done || current ? c.text : c.muted, fontWeight: current ? "700" : "500" }}>
                {s.label}
                {current && s.id === "recording" && step > 0 ? ` (part ${step})` : ""}
              </Text>
              {current ? <ActivityIndicator size="small" color={c.accent} /> : null}
            </View>
          );
        })}
      </View>

      {error ? <Text style={[styles.error, { color: c.danger }]}>{error}</Text> : null}

      {stage === "done" ? (
        <Pressable onPress={() => void listen()} style={[styles.primary, { backgroundColor: c.accent }]} accessibilityRole="button" accessibilityLabel="Play it">
          <Text style={{ color: c.onAccent, fontWeight: "700" }}>Play it</Text>
        </Pressable>
      ) : null}
      {stage === "done" && episodeId && token ? (
        <View style={styles.artBox}>
          <Text style={{ color: c.muted, textAlign: "center" }}>Give this episode its own picture (optional).</Text>
          <EpisodeArtButton token={token} episodeId={episodeId} imageUrl={artUrl} onChange={setArtUrl} />
        </View>
      ) : null}

      {working && !confirmCancel ? (
        <Pressable onPress={() => setConfirmCancel(true)} style={[styles.ghost, { borderColor: c.border }]} accessibilityRole="button" accessibilityLabel="Cancel episode">
          <Text style={{ color: c.text, fontWeight: "600" }}>Cancel</Text>
        </Pressable>
      ) : null}
      {working && confirmCancel ? (
        <View style={[styles.confirm, { borderColor: c.hairline }]} accessibilityLabel="Confirm cancel">
          <Text style={{ color: c.text }}>Stop making this episode? Anything made so far is thrown away.</Text>
          <View style={styles.row}>
            <Pressable onPress={() => setConfirmCancel(false)} style={[styles.ghost, { borderColor: c.border }]} accessibilityRole="button" accessibilityLabel="Keep going">
              <Text style={{ color: c.text, fontWeight: "600" }}>Keep going</Text>
            </Pressable>
            <Pressable onPress={cancel} disabled={cancelling} style={[styles.primary, { backgroundColor: c.danger }]} accessibilityRole="button" accessibilityLabel="Yes, cancel">
              <Text style={{ color: c.onAccent, fontWeight: "700" }}>{cancelling ? "Cancelling…" : "Yes, cancel"}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {!confirmCancel ? (
        <Pressable onPress={() => router.back()} style={[styles.ghost, { borderColor: c.border }]} accessibilityRole="button" accessibilityLabel={working ? "Keep browsing" : "Back to my shows"}>
          <Text style={{ color: c.text, fontWeight: "600" }}>{working ? "Keep browsing" : "Back to my shows"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 24, gap: 14 },
  title: { fontSize: 24, fontWeight: "600", textAlign: "center", marginTop: 8 },
  sub: { textAlign: "center" },
  list: { gap: 12, marginVertical: 8 },
  stageRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  bullet: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  error: { textAlign: "center" },
  primary: { alignSelf: "center", paddingHorizontal: 22, paddingVertical: 11, borderRadius: 999 },
  ghost: { alignSelf: "center", paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999, borderWidth: 1 },
  confirm: { borderTopWidth: 1, paddingTop: 12, gap: 10 },
  row: { flexDirection: "row", justifyContent: "center", gap: 10 },
  artBox: { gap: 6, alignSelf: "stretch" },
});
