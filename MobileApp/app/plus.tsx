import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../lib/auth";
import { useApi } from "../lib/useApi";
import { useTheme } from "../lib/theme-context";
import { billingApi, buyPlus, loadProduct, loadStore, manageUrl, restorePlus, type PlusStatus, type StoreProduct } from "../lib/billing";

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

// NEON Glow: what it unlocks, the Play price, subscribe / restore / manage.
export default function Plus() {
  const { colors: c } = useTheme();
  const { preview } = useAuth();
  const load = useCallback((t: string) => billingApi.status(t), []);
  const { data, setData, error, token } = useApi<PlusStatus>(load);
  const [product, setProduct] = useState<StoreProduct | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const store = loadStore();

  // Price comes from Play, never hard-coded, so it's right in every country.
  useEffect(() => {
    if (!store || !data?.enabled || data.plus.active) return;
    loadProduct(store, data.productId).then(setProduct).catch(() => setProduct(null));
    // A purchase the app didn't get to confirm last time (crash, no signal) is sent now.
    if (token) restorePlus(store, token, data.productId).then((s) => s && setData(s)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.enabled, data?.plus.active, data?.productId, token]);

  async function subscribe() {
    if (!store || !data || !product || !token) return;
    setBusy(true);
    setNote(null);
    const r = await buyPlus(store, token, data, product);
    setBusy(false);
    if (r.kind === "active") {
      setData(r.status);
      setNote(r.status.plus.active ? "Welcome to NEON Glow." : "Google Play took the payment; it can take a minute to show here.");
    } else if (r.kind === "pending") setNote("Your payment is pending. Glow turns on as soon as Google Play confirms it.");
    else if (r.kind === "error") setNote(r.message);
  }

  async function restore() {
    if (!store || !data || !token) return;
    setBusy(true);
    setNote(null);
    try {
      const s = await restorePlus(store, token, data.productId);
      if (s) setData(s);
      setNote(s?.plus.active ? "NEON Glow restored." : "No NEON Glow subscription found on this Google account.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "We couldn't restore purchases.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <Text style={[styles.pad, { color: c.danger }]}>{error}</Text>;
  if (!data) return <ActivityIndicator style={styles.pad} color={c.accent} />;

  const until = formatDate(data.plus.expiresAt);
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.wrap}>
      <Text style={[styles.title, { color: c.heading }]}>NEON Glow</Text>
      <Text style={[styles.lead, { color: c.muted }]}>More of your own shows, more episodes a month, and a voice in Live chat.</Text>

      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.perk, { color: c.text }]}>• Up to {data.perks.shows} shows of your own</Text>
        <Text style={[styles.perk, { color: c.text }]}>• Up to {data.perks.episodesPerMonth} new episodes a month</Text>
        <Text style={[styles.perk, { color: c.text }]}>• Post in Live chat</Text>
      </View>

      {data.plus.active ? (
        <>
          <Text style={[styles.status, { color: c.accent }]} accessibilityRole="header">You have NEON Glow</Text>
          {data.plus.source === "play" && until ? (
            <Text style={[styles.small, { color: c.muted }]}>
              {data.plus.autoRenewing ? `Renews ${until}.` : `Ends ${until}; it won't renew.`}
            </Text>
          ) : null}
          {data.plus.source === "play" ? (
            <Pressable
              onPress={() => Linking.openURL(manageUrl(data.productId))}
              style={[styles.btn, { borderColor: c.border }]}
              accessibilityRole="link"
            >
              <Text style={[styles.btnText, { color: c.text }]}>Manage or cancel in Google Play</Text>
            </Pressable>
          ) : null}
        </>
      ) : preview ? (
        <Text style={[styles.small, { color: c.muted }]}>Purchases are off in preview mode. Sign in to get NEON Glow.</Text>
      ) : !data.enabled ? (
        <Text style={[styles.small, { color: c.muted }]}>NEON Glow is coming soon.</Text>
      ) : !store ? (
        <Text style={[styles.small, { color: c.muted }]}>
          {Platform.OS === "web" ? "Get NEON Glow in the NEON Android app." : "Get NEON Glow in the NEON app from Google Play."}
        </Text>
      ) : (
        <>
          <Pressable
            onPress={subscribe}
            disabled={busy || !product}
            style={[styles.primary, { backgroundColor: c.accent, opacity: busy || !product ? 0.6 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel="Subscribe to NEON Glow"
          >
            {busy ? (
              <ActivityIndicator color={c.onAccent} />
            ) : (
              <Text style={[styles.primaryText, { color: c.onAccent }]}>
                {product ? `Subscribe for ${product.displayPrice} a month` : "Loading price…"}
              </Text>
            )}
          </Pressable>
          <Text style={[styles.small, { color: c.muted }]}>
            Billed monthly through Google Play. Renews automatically until you cancel; cancel anytime in Google Play &gt; Payments &amp;
            subscriptions.
          </Text>
          <Pressable onPress={restore} disabled={busy} style={[styles.btn, { borderColor: c.border }]} accessibilityRole="button">
            <Text style={[styles.btnText, { color: c.text }]}>Restore purchases</Text>
          </Pressable>
        </>
      )}
      {note ? <Text style={[styles.small, { color: c.text }]}>{note}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 24 },
  wrap: { padding: 20, gap: 14 },
  title: { fontSize: 26, fontWeight: "800" },
  lead: { fontSize: 15 },
  card: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 },
  perk: { fontSize: 15 },
  status: { fontSize: 18, fontWeight: "700" },
  small: { fontSize: 13 },
  primary: { borderRadius: 999, paddingVertical: 14, alignItems: "center" },
  primaryText: { fontSize: 16, fontWeight: "700" },
  btn: { borderWidth: 1, borderRadius: 999, paddingVertical: 12, alignItems: "center" },
  btnText: { fontSize: 14, fontWeight: "600" },
});
