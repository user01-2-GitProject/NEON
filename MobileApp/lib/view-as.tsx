// "View as" test switch for admins (owners): preview the app as Admin, a free
// user or a subscriber. Persisted on the device; the real role never changes.
import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { ViewAs } from "./api";

const KEY = "neon_view_as";
const VALUES: ViewAs[] = ["admin", "free", "subscriber"];

type ViewAsState = {
  viewAs: ViewAs;
  setViewAs: (v: ViewAs) => Promise<void>;
};

const Ctx = createContext<ViewAsState | null>(null);

export function ViewAsProvider({ children }: { children: ReactNode }) {
  const [viewAs, setState] = useState<ViewAs>("admin");

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((v) => { if (v && (VALUES as string[]).includes(v)) setState(v as ViewAs); })
      .catch(() => {});
  }, []);

  const setViewAs = useCallback(async (v: ViewAs) => {
    setState(v);
    await SecureStore.setItemAsync(KEY, v).catch(() => {});
  }, []);

  return <Ctx.Provider value={{ viewAs, setViewAs }}>{children}</Ctx.Provider>;
}

/** Effective view for a user whose real role is `realRole`. Non-admins are always "free". */
export function useViewAs(realRole?: string | null) {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useViewAs must be used inside ViewAsProvider");
  const isRealAdmin = realRole === "owner";
  const viewAs: ViewAs = isRealAdmin ? ctx.viewAs : "free";
  return { viewAs, isRealAdmin, isAdmin: viewAs === "admin", isSubscriber: viewAs === "subscriber", setViewAs: ctx.setViewAs };
}
