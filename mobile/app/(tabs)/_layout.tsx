import { Tabs, useRouter } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MiniPlayer } from "../../components";
import { NavIcon, type NavIconName } from "../../components/NavIcon";
import { useTheme } from "../../lib/theme-context";

// The mockup's five-icon nav: LIVE is the big circle in the middle, Create sits
// at the far right. Settings is reached from the profile circle on Home.
const NAV: { route: string; label: string; icon: NavIconName | null }[] = [
  { route: "index", label: "Home", icon: "home" },
  { route: "browse", label: "Search", icon: "search" },
  { route: "live", label: "LIVE", icon: null },
  { route: "downloads", label: "Library", icon: "library" },
  { route: "create", label: "Create", icon: "create" },
];

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

function BottomBar({ state, emitter, navigateToTab }: TabBarProps) {
  const { colors: c } = useTheme();
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index]?.name;

  // The same steps the stock tab bar takes on a tap.
  function select(name: string) {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (current !== name && !event.defaultPrevented) navigateToTab(route.key);
  }
  return (
    <View style={{ backgroundColor: c.bg }}>
      <MiniPlayer />
      <View style={[styles.nav, { borderTopColor: c.hairline, paddingBottom: Math.max(insets.bottom, 8) }]}>
        {NAV.map((item) => {
          const active = current === item.route;
          const tint = active ? c.hairline : c.muted;
          return (
            <Pressable
              key={item.route}
              onPress={() => select(item.route)}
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

export default function TabsLayout() {
  const { colors: c } = useTheme();
  const router = useRouter();
  return (
    <Tabs
      tabBar={(props) => <BottomBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: c.bg, borderBottomColor: c.hairline },
        headerTintColor: c.text,
        // The custom bar draws itself; these keep any stock tab UI on theme.
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.hairline },
        tabBarActiveTintColor: c.accent,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", headerShown: false }} />
      <Tabs.Screen name="browse" options={{ title: "Search" }} />
      <Tabs.Screen name="live" options={{ title: "Live" }} />
      <Tabs.Screen name="downloads" options={{ title: "Library" }} />
      <Tabs.Screen name="create" options={{ title: "Create" }} />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          headerLeft: () => (
            <Pressable onPress={() => router.navigate("/")} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to Home">
              <Text style={[styles.backText, { color: c.text }]}>‹</Text>
            </Pressable>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  item: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 3 },
  label: { fontSize: 10, fontWeight: "700" },
  live: { width: 52, height: 52, borderRadius: 26, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  liveText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  back: { paddingHorizontal: 16, paddingVertical: 4 },
  backText: { fontSize: 28 },
});
