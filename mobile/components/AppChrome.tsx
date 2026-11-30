// The app's chrome shared by every signed-in page: the footer (mini-player +
// five-button nav) and the profile circle that sits top-left.
import { usePathname, useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MiniPlayer } from "../components";
import { useTheme } from "../lib/theme-context";
import { themes } from "../lib/theme";
import { NavIcon, type NavIconName } from "./NavIcon";

// LIVE is the big circle in the middle, Create sits at the far right.
const NAV: { href: "/" | "/browse" | "/live" | "/downloads" | "/create"; label: string; icon: NavIconName | null }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/browse", label: "Search", icon: "search" },
  { href: "/live", label: "LIVE", icon: null },
  { href: "/downloads", label: "Library", icon: "library" },
  { href: "/create", label: "Create", icon: "create" },
];

export function Footer() {
  const { colors: c } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const path = usePathname();

  return (
    <View style={{ backgroundColor: c.bg }}>
      <MiniPlayer />
      <View style={[styles.nav, { borderTopColor: c.hairline, paddingBottom: Math.max(insets.bottom, 8) }]}>
        {NAV.map((item) => {
          const active = path === item.href;
          const tint = active ? c.hairline : c.muted;
          return (
            <Pressable
              key={item.href}
              onPress={() => {
                if (!active) router.navigate(item.href);
              }}
              style={styles.item}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
            >
              {item.icon ? (
                <>
                  <NavIcon name={item.icon} color={tint} />
                  <Text style={[styles.label, { color: tint }]}>{item.label}</Text>
                </>
              ) : (
                <View style={[styles.live, { backgroundColor: c.live, borderColor: active ? c.hairline : "transparent" }]}>
                  <Text style={styles.liveText}>LIVE</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// The profile circle. Opens the Profile page (where Settings lives).
export function ProfileCircle({ size = 36 }: { size?: number }) {
  const { colors: c } = useTheme();
  const router = useRouter();
  const path = usePathname();
  return (
    <Pressable
      onPress={() => {
        if (path !== "/profile") router.push("/profile");
      }}
      hitSlop={6}
      style={[styles.profile, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.hairline }]}
      accessibilityRole="button"
      accessibilityLabel="Profile"
    >
      <Text style={styles.profileText}>N</Text>
    </Pressable>
  );
}

// The sticky header on every page: profile circle + the network name in two
// small rows, with a back chevron first when there is somewhere to go back to.
export function AppHeader({ canGoBack, inset = true }: { canGoBack?: boolean; inset?: boolean }) {
  const { colors: c } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { backgroundColor: c.bg, paddingTop: (inset ? insets.top : 0) + 6 }]}>
      {canGoBack ? (
        <Pressable onPress={() => router.back()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={[styles.backText, { color: c.text }]}>‹</Text>
        </Pressable>
      ) : null}
      <ProfileCircle />
      <View accessibilityRole="header">
        <Text style={[styles.networkText, { color: c.hairline }]}>needlessly engineered</Text>
        <Text style={[styles.networkText, styles.networkIndent, { color: c.hairline }]}>online network</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  item: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 3 },
  label: { fontSize: 10, fontWeight: "700" },
  live: { width: 52, height: 52, borderRadius: 26, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  liveText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  profile: { alignItems: "center", justifyContent: "center" },
  profileText: { color: themes.light.bg, fontWeight: "800" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingBottom: 6 },
  networkText: { fontSize: 11, fontWeight: "700", letterSpacing: 1.5, lineHeight: 14 },
  networkIndent: { paddingLeft: 48 },
  backText: { fontSize: 28, lineHeight: 30 },
});
