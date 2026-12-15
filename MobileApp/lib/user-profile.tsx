// The signed-in user's profile: display name, username and picture, shared by
// the profile page and the header's profile circle. The avatar endpoint needs
// an auth header, which <Image> can't send, so the picture is fetched with the
// bearer token and handed around as a data URI.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, fetchAuthImage, type Me } from "./api";
import { useAuth } from "./auth";

type UserProfileState = {
  /** The signed-in user, or null while loading / signed out. */
  user: Me | null;
  /** The profile picture as a data URI, ready for <Image source={{ uri }} />. */
  avatarUri: string | null;
  loading: boolean;
  error: string | null;
  /** Reload the profile and picture (for example after editing them). */
  refresh: () => Promise<void>;
};

const UserProfileContext = createContext<UserProfileState | null>(null);

export function UserProfileProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [user, setUser] = useState<Me | null>(null);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only the newest load may write state; a slow earlier fetch must not win.
  const generation = useRef(0);

  const load = useCallback(async () => {
    const run = ++generation.current;
    if (!token) {
      setUser(null);
      setAvatarUri(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const me = await api.me(token);
      if (run !== generation.current) return;
      setUser(me);
      const uri = me.avatar_url ? await fetchAuthImage(token, me.avatar_url) : null;
      if (run !== generation.current) return;
      setAvatarUri(uri);
    } catch (e) {
      if (run !== generation.current) return;
      setError(e instanceof Error ? e.message : "Could not load your profile");
    } finally {
      if (run === generation.current) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
    // Bump the generation on unmount so in-flight loads are dropped.
    return () => {
      generation.current += 1;
    };
  }, [load]);

  const value = useMemo(
    () => ({ user, avatarUri, loading, error, refresh: load }),
    [user, avatarUri, loading, error, load],
  );

  return <UserProfileContext.Provider value={value}>{children}</UserProfileContext.Provider>;
}

export function useUserProfile(): UserProfileState {
  const ctx = useContext(UserProfileContext);
  if (!ctx) throw new Error("useUserProfile must be used inside UserProfileProvider");
  return ctx;
}
