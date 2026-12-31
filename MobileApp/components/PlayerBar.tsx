import { useRouter } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { absoluteUrl, episodeArtUrl } from "../lib/api";
import { displayFont } from "../lib/fonts";
import { playedBars, waveform } from "../lib/home";
import { formatTime, nextSpeed } from "../lib/playback";
import { usePlayer } from "../lib/player";
import { brand, themes } from "../lib/theme";
import { OnAirSign } from "./OnAirSign";

// The player above the bottom buttons, the same one as on the website: small,
// open, and open with what's up next. Opening and shrinking never touch the
// sound (lib/player.tsx). It pushes the page up instead of covering it. The full
// Now Playing screen is a tap on the title of the open one.
const c = themes.dark;
const BARS = 32;
const STATION_ART = require("../assets/neon-live.jpg");

const Chevron = ({ up }: { up: boolean }) => <View style={[styles.chevron, { transform: [{ translateY: up ? 2 : -2 }, { rotate: up ? "-45deg" : "135deg" }] }]} />;
const Cross = () => (
  <View style={styles.cross}>
    <View style={[styles.crossLine, { transform: [{ rotate: "45deg" }] }]} />
    <View style={[styles.crossLine, { transform: [{ rotate: "-45deg" }] }]} />
  </View>
);

export function PlayerBar() {
  const { current, station, playing, toggle, toggleStation, stop, seekBy, seekTo, currentTime, duration, rate, setRate, queue, play, panel, setPanel } = usePlayer();
  const router = useRouter();
  const { height } = useWindowDimensions();
  if (!current && !station) return null;

  const { open } = panel;
  const listed = open && panel.list && queue.length > 0;
  const art = current ? episodeArtUrl(current) : null;
  const title = station ? station.title : (current?.title ?? "");
  const canSeek = duration > 0;
  const seekable = {
    accessibilityRole: "adjustable" as const,
    accessibilityLabel: "Playback position",
    accessibilityValue: canSeek ? { min: 0, max: Math.round(duration), now: Math.round(currentTime), text: `${formatTime(currentTime)} of ${formatTime(duration)}` } : { text: "Duration unavailable" },
    accessibilityActions: canSeek ? [{ name: "increment" }, { name: "decrement" }] : [],
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => seekBy(event.nativeEvent.actionName === "increment" ? 15 : -15),
  };

  const playButton = (
    <Pressable onPress={station ? toggleStation : toggle} style={({ pressed }) => [styles.play, { opacity: pressed ? 0.72 : 1 }]} accessibilityRole="button" accessibilityLabel={playing ? "Pause" : "Play"}>
      {playing ? (
        <View style={styles.pauseIcon}>
          <View style={styles.pauseBar} />
          <View style={styles.pauseBar} />
        </View>
      ) : (
        <View style={styles.playIcon} />
      )}
    </Pressable>
  );
  const skip = (seconds: number) => (
    <Pressable onPress={() => seekBy(seconds)} disabled={!canSeek} style={({ pressed }) => [styles.square, { opacity: pressed || !canSeek ? 0.5 : 1 }]} accessibilityRole="button" accessibilityLabel={`${seconds < 0 ? "Back" : "Forward"} 15 seconds`}>
      <Text style={styles.squareText}>{seconds < 0 ? "−15" : "+15"}</Text>
    </Pressable>
  );

  return (
    <View style={styles.bar} accessibilityLabel="Now playing">
      {!open && !station ? <View style={[styles.line, { width: `${canSeek ? Math.min(100, (currentTime / duration) * 100) : 0}%` }]} /> : null}
      <View style={[styles.head, open && styles.headOpen]}>
        {open ? null : playButton}
        <Pressable
          onPress={() => (!open ? setPanel({ open: true, list: true }) : station ? router.navigate("/live") : router.push("/player"))}
          style={styles.words}
          accessibilityRole="button"
          accessibilityLabel={open ? (station ? "Open Live" : "Open now playing") : `${title}. Open the player`}
        >
          {station ? <Image source={STATION_ART} style={open ? styles.artOpen : styles.art} /> : art ? <Image source={{ uri: absoluteUrl(art) }} style={open ? styles.artOpen : styles.art} /> : null}
          <View style={styles.info}>
            <View style={styles.top}>
              <Text style={styles.show} numberOfLines={1}>{station ? "NEON Live" : current?.show_title}</Text>
              {station ? <OnAirSign on={station.on} /> : null}
            </View>
            <Text style={[styles.title, open && styles.titleOpen, { fontFamily: displayFont }]} numberOfLines={open ? 2 : 1}>{title}</Text>
            {station && open ? <Text style={styles.note} numberOfLines={1}>{station.dj ? `With ${station.dj} · ` : ""}AI-made music</Text> : null}
          </View>
        </Pressable>
        <View style={open ? styles.toolsOpen : styles.tools}>
          <Pressable onPress={() => setPanel({ open: !open, list: true })} style={styles.tool} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? "Make the player small" : "Open the player"}>
            <Chevron up={!open} />
          </Pressable>
          <Pressable onPress={stop} style={styles.tool} accessibilityRole="button" accessibilityLabel="Stop and close the player">
            <Cross />
          </Pressable>
        </View>
      </View>

      {open ? (
        <View style={styles.controls}>
          {station ? null : skip(-15)}
          {playButton}
          {station ? null : (
            <>
              {skip(15)}
              <Text style={styles.time}>{formatTime(currentTime)}</Text>
              <View style={styles.wave} accessible {...seekable}>
                {waveform(current?.id ?? "", BARS).map((height, i) => (
                  <Pressable key={i} onPress={() => { if (canSeek) seekTo(((i + 0.5) / BARS) * duration); }} style={styles.waveSlot} accessible={false}>
                    <View style={[styles.waveBar, { height: height * 24, backgroundColor: i < playedBars(currentTime, duration, BARS) ? c.softGold : c.border }]} />
                  </Pressable>
                ))}
              </View>
              <Pressable onPress={() => setRate(nextSpeed(rate))} style={({ pressed }) => [styles.square, { opacity: pressed ? 0.5 : 1 }]} accessibilityRole="button" accessibilityLabel={`Playback speed ${rate}x`}>
                <Text style={styles.squareText}>{rate}×</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : null}

      {open && queue.length > 0 ? (
        <Pressable onPress={() => setPanel({ list: !panel.list })} style={styles.next} accessibilityRole="button" accessibilityState={{ expanded: listed }} accessibilityLabel={`Up next: ${queue[0].title}`}>
          <Text style={styles.nextLabel}>Up next</Text>
          <Text style={styles.nextTitle} numberOfLines={1}>{queue[0].title}</Text>
          <Chevron up={!listed} />
        </Pressable>
      ) : null}
      {listed ? (
        <ScrollView style={[styles.list, { maxHeight: Math.min(200, height * 0.25) }]}>
          {queue.map((episode) => (
            <Pressable key={episode.id} onPress={() => play(episode)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.panel2 }]} accessibilityRole="button" accessibilityLabel={`Play ${episode.title}`}>
              <Text style={styles.rowTitle} numberOfLines={1}>{episode.title}</Text>
              {episode.seconds ? <Text style={styles.rowTime}>{Math.max(1, Math.round(episode.seconds / 60))} min</Text> : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

// Square, with the thin three-tone edge and gold for the light line, like the
// website's. Only the play button is round.
const edge = { borderWidth: 1, borderTopColor: c.softGold, borderLeftColor: c.softGold, borderRightColor: "#071720", borderBottomColor: "#071720" };
const styles = StyleSheet.create({
  bar: { backgroundColor: c.card, borderTopWidth: 1, borderBottomWidth: 1, borderColor: brand.antiqueGold },
  line: { position: "absolute", top: -1, left: 0, height: 2, backgroundColor: "#F6E2A4" },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 10, paddingVertical: 8 },
  headOpen: { alignItems: "flex-start", paddingTop: 12, paddingLeft: 12 },
  words: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0, minHeight: 44 },
  info: { flex: 1, minWidth: 0, gap: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  art: { width: 44, height: 44, borderWidth: 1, borderColor: brand.antiqueGold },
  artOpen: { width: 84, height: 84, borderWidth: 1, borderColor: brand.antiqueGold },
  show: { flexShrink: 1, color: c.softGold, fontSize: 12, fontWeight: "700" },
  title: { color: c.text, fontSize: 16, fontWeight: "700" },
  titleOpen: { fontSize: 19, lineHeight: 23 },
  note: { color: "#A9BCD0", fontSize: 13, marginTop: 2 },
  tools: { flexDirection: "row" },
  toolsOpen: { flexDirection: "row", marginTop: -8 },
  tool: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  chevron: { width: 10, height: 10, borderTopWidth: 2, borderRightWidth: 2, borderColor: c.softGold },
  cross: { width: 18, height: 18, alignItems: "center", justifyContent: "center" },
  crossLine: { position: "absolute", width: 18, height: 2, backgroundColor: c.softGold },
  controls: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingBottom: 12, paddingTop: 2 },
  play: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: c.softGold },
  playIcon: { width: 0, height: 0, borderTopWidth: 9, borderBottomWidth: 9, borderLeftWidth: 15, borderTopColor: "transparent", borderBottomColor: "transparent", borderLeftColor: "#0B2230", marginLeft: 4 },
  pauseIcon: { flexDirection: "row", gap: 5 },
  pauseBar: { width: 5, height: 17, backgroundColor: "#0B2230" },
  square: { minWidth: 44, height: 44, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", backgroundColor: "#214859", ...edge },
  squareText: { color: c.text, fontSize: 13, fontWeight: "700" },
  time: { color: "#D7D5CB", fontSize: 12, fontVariant: ["tabular-nums"] },
  wave: { flex: 1, flexDirection: "row", alignItems: "center", height: 44 },
  waveSlot: { flex: 1, height: 44, alignItems: "center", justifyContent: "center" },
  waveBar: { width: 2 },
  next: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingLeft: 12, paddingRight: 18, borderTopWidth: 1, borderTopColor: brand.antiqueGold, backgroundColor: "#17323F" },
  nextLabel: { color: c.softGold, fontSize: 12, fontWeight: "700" },
  nextTitle: { flex: 1, color: c.text, fontSize: 14 },
  list: { flexGrow: 0, borderTopWidth: 1, borderTopColor: brand.antiqueGold },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: "#2B4C5D" },
  rowTitle: { flex: 1, color: c.text, fontSize: 14 },
  rowTime: { color: "#A9BCD0", fontSize: 12, fontVariant: ["tabular-nums"] },
});
