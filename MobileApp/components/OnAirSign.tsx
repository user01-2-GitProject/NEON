import { StyleSheet, Text, View } from "react-native";

/** The studio sign. Lit only while a song is really on (lib/station.ts). */
export function OnAirSign({ on }: { on: boolean }) {
  return (
    <View style={[styles.sign, on && styles.lit]} accessible accessibilityLabel={on ? "On air" : "Off the air"}>
      <Text style={[styles.text, on && styles.textLit]}>ON AIR</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sign: { borderWidth: 1, borderColor: "#6B3A3A", backgroundColor: "#1A2529", paddingHorizontal: 6, paddingVertical: 2 },
  lit: { borderColor: "#F2B8A8", backgroundColor: "#B3202C", shadowColor: "#E0384A", shadowOpacity: 0.8, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  text: { color: "#8C6A66", fontSize: 10, fontWeight: "700", letterSpacing: 1.2 },
  textLit: { color: "#FFF3E2" },
});
