import { useEffect, useRef, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Image, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";

// Full-size badges spin; compact rows blink the canonical alphabet N so it
// stays readable. Both assets ship inside the app for offline use.
export function OfficialBadge({ size = 22 }: { size?: number }) {
  const compact = size < 20;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!compact) return;
    let animation: Animated.CompositeAnimation | undefined;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced || cancelled) return;
      animation = Animated.loop(Animated.sequence([
        Animated.timing(opacity, { toValue: 0.35, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]));
      animation.start();
    });
    return () => {
      cancelled = true;
      animation?.stop();
    };
  }, [compact, opacity]);

  if (compact) {
    return (
      <Animated.Image
        source={require("../assets/brand/neon-letter-n.png")}
        style={{ width: size, height: size, marginRight: 5, opacity }}
        accessibilityLabel="NEON official show"
      />
    );
  }
  return (
    <Image
      source={require("../assets/brand/neon-logo-orbit-360-clean.gif")}
      style={{ width: size, height: size, borderRadius: size / 2, marginRight: 8 }}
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
