import { useContext, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { displayFont } from "../lib/fonts";
import { PlayerContext } from "../lib/player";
import { fetchStation, songPlace } from "../lib/station";
import { brand, themes } from "../lib/theme";
import { OnAirSign } from "./OnAirSign";

const c = themes.dark;

/** NEON Live, the music station, at the top of the Live tab. Nothing at all
 * while it's off, so there's never a button that plays nothing. */
export function StationCard() {
  const player = useContext(PlayerContext);
  const [song, setSong] = useState<{ title: string; dj: string | null } | null>(null);
  const watching = player !== null;

  useEffect(() => {
    if (!watching) return;
    let live = true;
    const look = () =>
      fetchStation()
        .then((now) => { if (live) setSong(now.on && songPlace(now) !== null ? { title: now.now.title, dj: now.dj } : null); })
        .catch(() => { if (live) setSong(null); });
    void look();
    const timer = setInterval(look, 60_000);
    return () => { live = false; clearInterval(timer); };
  }, [watching]);

  if (!player || !song) return null;
  const tuned = player.station !== null && player.playing;
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text style={styles.name}>NEON Live</Text>
        <OnAirSign on />
      </View>
      <Text style={[styles.title, { fontFamily: displayFont }]} numberOfLines={2}>{song.title}</Text>
      <Text style={styles.note}>{song.dj ? `With ${song.dj} · ` : ""}AI-made music</Text>
      <Pressable onPress={player.toggleStation} style={({ pressed }) => [styles.button, { opacity: pressed ? 0.72 : 1 }]} accessibilityRole="button" accessibilityLabel={tuned ? "Pause NEON Live" : "Tune in to NEON Live"}>
        <Text style={styles.buttonText}>{tuned ? "Pause" : "Tune in"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: c.card, borderWidth: 1, borderColor: brand.antiqueGold, padding: 14, gap: 4 },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { color: c.softGold, fontSize: 13, fontWeight: "700" },
  title: { color: c.text, fontSize: 20, fontWeight: "700" },
  note: { color: "#A9BCD0", fontSize: 13 },
  button: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", marginTop: 8, paddingHorizontal: 18, backgroundColor: c.softGold },
  buttonText: { color: c.onAccent, fontWeight: "700" },
});
