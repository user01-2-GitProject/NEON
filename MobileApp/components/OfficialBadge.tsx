import { type ReactNode } from "react";
import { Image, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";

// Full-size badges spin; compact rows use a static, legible alphabet N. Both assets ship inside the app for offline use.
export function OfficialBadge({ size = 22 }: { size?: number }) {
  const compact = size < 20;

  if (compact) {
    return (
      <Image
        source={require("../../shared/brand/neon-letter-n.png")}
        style={{ width: size, height: size, marginRight: 5 }}
        accessibilityLabel="NEON official show"
      />
    );
  }
  return (
    <Image
      source={require("../../shared/brand/neon-logo-orbit-360-clean.gif")}
      // The orbit art is a cream disc; the navy border is its edge on the cream
      // page (navy is the ink on cream), same treatment as the web badge.
      style={{ width: size, height: size, borderRadius: size / 2, marginRight: 8, borderWidth: 2, borderColor: "#183341" }}
      accessibilityLabel="NEON official show"
    />
  );
}

// A show name with the small badge in front when the show is NEON-official.
// Used wherever an episode row names its show (Following, Downloads, player bar).
export function ShowName({ official, style, children }: { official?: boolean; style?: StyleProp<TextStyle>; children: ReactNode }) {
  if (!official) return <Text style={style} numberOfLines={1}>{children}</Text>;
  return (
    <View style={styles.row}>
      <OfficialBadge size={14} />
      <Text style={[style, { flexShrink: 1 }]} numberOfLines={1}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center" } });
