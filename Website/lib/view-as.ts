// "View as" test switch. Real owners (admins) can preview the site as a
// free user or a subscriber without touching their stored role. Only the UI
// follows it; API permission checks keep using the real role.
export const VIEW_AS_COOKIE = "neon_view_as";
export const VIEW_AS_VALUES = ["admin", "free", "subscriber"] as const;
export type ViewAs = (typeof VIEW_AS_VALUES)[number];

export function parseViewAs(value: unknown): ViewAs | null {
  return typeof value === "string" && (VIEW_AS_VALUES as readonly string[]).includes(value) ? (value as ViewAs) : null;
}

export type ResolvedView = { viewAs: ViewAs; role: string; realRole: string; plan: "free" | "subscriber" | "admin" };

// Non-owners always see their real role; the switch only applies to owners.
// "Owner" here means the codebase-wide predicate — role owner AND
// owner_approved (lib/live.ts, lib/show-access.ts, lib/token-owner.ts). A
// stored owner who has not been approved (mobile and email-code sign-ins
// leave owner_approved at its false default) is a member for viewing
// purposes: the page gates read this view, so role alone must not open the
// owner screens (episode edit renders draft scripts server-side).
export function resolveViewAs(
  realRole: string | undefined | null,
  ownerApproved: boolean | undefined | null,
  requested: unknown,
): ResolvedView {
  const real = realRole ?? "member";
  if (real !== "owner" || ownerApproved !== true) {
    return { viewAs: "free", role: real === "owner" ? "member" : real, realRole: real, plan: "free" };
  }
  const viewAs = parseViewAs(requested) ?? "admin";
  if (viewAs === "admin") return { viewAs, role: "owner", realRole: real, plan: "admin" };
  return { viewAs, role: "member", realRole: real, plan: viewAs };
}
