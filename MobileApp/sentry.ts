// Mobile Sentry init. Imported once from app/_layout.tsx.
// Expo inlines EXPO_PUBLIC_* at build time; release builds set NODE_ENV=production.
// @ts-ignore -- installed from package.json in real builds
import * as Sentry from "@sentry/react-native";

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
export const sentryEnabled = process.env.NODE_ENV === "production" && Boolean(dsn);

if (sentryEnabled) {
  Sentry.init({
    dsn,
    // Errors only: keep the free-tier 5k events/month budget for issues.
    tracesSampleRate: 0,
    sendDefaultPii: false,
    // URLs can contain RSS tokens and one-time sign-in codes. Keep error stacks,
    // but do not send automatic navigation, request, or console breadcrumbs.
    beforeBreadcrumb: () => null,
    beforeSend(event) {
      delete event.breadcrumbs;
      delete event.request;
      delete event.user;
      delete event.extra;
      return event;
    },
  });
}
