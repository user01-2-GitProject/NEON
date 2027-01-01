"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ME_CHANGED } from "@/lib/me-changed";

type Profile = {
  id: string;
  email: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

export default function ProfileSettingsPanel() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // The circles in the header and the tab bar, and this page's own top row.
  function showEverywhere() {
    window.dispatchEvent(new Event(ME_CHANGED));
    router.refresh();
  }

  function apply(p: Profile) {
    setProfile(p);
    setDisplayName(p.display_name ?? "");
    setUsername(p.username ?? "");
  }

  async function load() {
    setError(null);
    try {
      const res = await fetch("/api/me/profile", { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { profile?: Profile; error?: string };
      if (!res.ok || !data.profile) throw new Error(data.error || "Failed to load profile");
      apply(data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: displayName, username }),
      });
      const data = (await res.json().catch(() => ({}))) as { profile?: Profile; error?: string };
      if (!res.ok || !data.profile) throw new Error(data.error || "Failed to save profile");
      apply(data.profile);
      setSaved(true);
      showEverywhere();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function uploadAvatar(file: File) {
    setAvatarBusy(true);
    setError(null);
    setSaved(false);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/me/avatar", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { avatar_url?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to upload picture");
      setProfile((p) => (p ? { ...p, avatar_url: data.avatar_url ?? p.avatar_url } : p));
      setSaved(true);
      showEverywhere();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAvatarBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removeAvatar() {
    if (!window.confirm("Remove your profile picture?")) return;
    setAvatarBusy(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/me/avatar", { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to remove picture");
      setProfile((p) => (p ? { ...p, avatar_url: null } : p));
      setSaved(true);
      showEverywhere();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAvatarBusy(false);
    }
  }

  const initial = (displayName.trim() || profile?.email || "N").trim().charAt(0).toUpperCase() || "N";

  return (
    <section className="panel profile-settings-panel">
      <h3>Name and photo</h3>
      <p className="muted">Set your display name, username, and profile picture. These apply to your account across NEON.</p>

      <div className="profile-settings-avatar-row">
        <div className="profile-settings-avatar" aria-hidden="true">
          {profile?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.avatar_url} alt="" className="profile-settings-avatar-img" />
          ) : (
            <span>{initial}</span>
          )}
        </div>
        <div className="profile-settings-avatar-actions">
          <label className="btn secondary profile-settings-upload-btn">
            {avatarBusy ? "Uploading…" : "Upload picture"}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg"
              hidden
              disabled={avatarBusy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadAvatar(f);
              }}
            />
          </label>
          {profile?.avatar_url ? (
            <button type="button" className="btn secondary" disabled={avatarBusy} onClick={removeAvatar}>
              Remove
            </button>
          ) : null}
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>JPG or PNG, up to 4 MB.</p>
        </div>
      </div>

      <form onSubmit={save}>
        <label htmlFor="displayName">Display name</label>
        <input
          id="displayName"
          disabled={profile === null}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="How your name appears"
          maxLength={60}
        />

        <label htmlFor="username" style={{ marginTop: 12 }}>Username</label>
        <input
          id="username"
          disabled={profile === null}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="letters, numbers, underscores"
          maxLength={30}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>
          Optional. 3-30 characters. Used for account identity where supported.
        </p>

        {error ? <p className="error">{error}</p> : null}
        {saved ? <p className="muted" style={{ marginTop: 8 }}>✅ Saved</p> : null}

        <div style={{ marginTop: 14 }}>
          <button type="submit" disabled={busy || profile === null}>
            {busy ? "Saving…" : "Save profile"}
          </button>
        </div>
      </form>
    </section>
  );
}
