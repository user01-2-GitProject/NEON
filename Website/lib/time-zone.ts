// The time zone someone picked in Settings, for pages in the browser. It is
// saved with the account; /api/viewer keeps this cookie in step on every device.
export const TIME_ZONE_COOKIE = "neon_tz";

export function timeZoneCookie(zone: string | null): string {
  return `${TIME_ZONE_COOKIE}=${zone ? encodeURIComponent(zone) : ""}; Path=/; Max-Age=${zone ? 31536000 : 0}; SameSite=Lax`;
}

export function myTimeZone(fallback = "America/New_York"): string {
  try {
    const saved = document.cookie.split("; ").find((c) => c.startsWith(`${TIME_ZONE_COOKIE}=`))?.slice(TIME_ZONE_COOKIE.length + 1);
    if (saved) {
      const zone = decodeURIComponent(saved);
      new Intl.DateTimeFormat("en-US", { timeZone: zone });
      return zone;
    }
  } catch {
    // Not a zone this browser knows: use its own.
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone || fallback;
}
