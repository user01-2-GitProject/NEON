import { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { absoluteUrl, creatorApi } from "../lib/api";
import { pickEpisodeArt } from "../lib/pick-art";
import { useTheme } from "../lib/theme-context";

// A place for one episode's picture: shows the art (or the show's cover it
// falls back to), with "Add episode art" / "Change art" and "Use show cover".
// Pictures are cropped square and sized for the server before upload.
export function EpisodeArtButton({
  token,
  episodeId,
  imageUrl,
  fallbackUrl,
  onChange,
  pick = pickEpisodeArt,
}: {
  token: string;
  episodeId: string;
  imageUrl: string | null | undefined;
  fallbackUrl?: string | null;
  onChange?: (imageUrl: string | null) => void;
  /** Swappable for tests. */
  pick?: () => Promise<string | null>;
}) {
  const { colors: c } = useTheme();
  const [current, setCurrent] = useState<string | null>(imageUrl ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const shown = current ?? fallbackUrl ?? null;

  async function choose() {
    setError(null);
    setNote(null);
    try {
      const uri = await pick();
      if (!uri) return;
      setBusy(true);
      const url = await creatorApi.episodeArt(token, episodeId, uri);
      setCurrent(url);
      setNote("Episode art saved.");
      onChange?.(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that picture.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      await creatorApi.removeEpisodeArt(token, episodeId);
      setCurrent(null);
      setNote("Using the show's cover.");
      onChange?.(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change it.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap} accessibilityLabel="Episode art">
      {shown ? (
        <Image source={{ uri: absoluteUrl(shown) }} style={[styles.art, { borderColor: c.border }]} accessibilityLabel={current ? "Episode art" : "Show cover"} />
      ) : (
        <View style={[styles.art, { borderColor: c.border }]} />
      )}
      <View style={styles.side}>
        <Pressable
          onPress={() => void choose()}
          disabled={busy}
          style={[styles.btn, { borderColor: c.accent }]}
          accessibilityRole="button"
          accessibilityLabel={current ? "Change episode art" : "Add episode art"}
        >
          {busy ? <ActivityIndicator size="small" color={c.accent} /> : <Text style={{ color: c.accent, fontWeight: "700" }}>{current ? "Change art" : "Add episode art"}</Text>}
        </Pressable>
        {current && !busy ? (
          <Pressable onPress={() => void remove()} style={[styles.btn, { borderColor: c.border }]} accessibilityRole="button" accessibilityLabel="Use show cover">
            <Text style={{ color: c.text, fontWeight: "600" }}>Use show cover</Text>
          </Pressable>
        ) : null}
        {error ? <Text style={[styles.small, { color: c.danger }]}>{error}</Text> : null}
        {note ? <Text style={[styles.small, { color: c.muted }]}>{note}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", gap: 12, alignItems: "center", marginTop: 6 },
  art: { width: 64, height: 64, borderRadius: 8, borderWidth: 1 },
  side: { flex: 1, gap: 6, alignItems: "flex-start" },
  btn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, minHeight: 36, justifyContent: "center" },
  small: { fontSize: 13 },
});
