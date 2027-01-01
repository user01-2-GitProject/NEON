import LiveProviderSettings from "@/components/LiveProviderSettings";
import Link from "next/link";
import { viewForSession } from "@/lib/view-as-server";
import SettingsForm from "@/components/SettingsForm";
import HermesSettings from "@/components/HermesSettings";
import LimitsPanel from "@/components/LimitsPanel";
import VoiceSettingsPanel from "@/components/VoiceSettingsPanel";
import MachinesPanel from "@/components/MachinesPanel";
import DevicesPanel from "@/components/DevicesPanel";
import TokenAdmin from "@/components/TokenAdmin";
import DeleteAccountPanel from "@/components/DeleteAccountPanel";
import { EmailChoicePanel } from "@/components/EmailChoicePanel";
import AccountPanel from "@/components/AccountPanel";
import BillingPanel from "@/components/BillingPanel";
import EmailPasswordPanel from "@/components/EmailPasswordPanel";
import PreferencesPanel from "@/components/PreferencesPanel";
import SignOutButton from "@/components/SignOutButton";
import ProfileSettingsPanel from "@/components/ProfileSettingsPanel";
import ViewAsSwitcher from "@/components/ViewAsSwitcher";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getPreferences } from "@/lib/account-settings";
import { getUserProfile } from "@/lib/profile";
import { sql } from "@/lib/db";
import { getMembershipConfig } from "@/lib/membership";
import { planNameOf } from "@/lib/plan-view";

import "../neon-home.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = { title: "Settings | NEON", alternates: { canonical: "/settings" }, robots: { index: false } };

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?next=/settings");
  // viewForSession reads owner_approved from the users table and
  // getUserProfile reads the profile row; both only need the session, and
  // each `sql` call is its own HTTPS round-trip, so fire them together
  // instead of serializing two round-trips per settings load.
  const [view, profile, paidPlan, memberships, prefs] = await Promise.all([
    viewForSession(session),
    getUserProfile(sql, session.user.id),
    planNameOf(sql, session.user.id),
    getMembershipConfig(),
    getPreferences(sql, session.user.id),
  ]);
  const email = profile?.email ?? session.user.email ?? "";
  const version = process.env.NEON_VERSION || "unknown";
  const isOwner = view.role === "owner";
  const name = profile?.display_name || session.user.name || session.user.email || "NEON Listener";
  const avatarUrl = profile?.avatar_url ?? null;
  const plan = view.plan === "admin" ? "Admin" : view.plan === "subscriber" ? "Subscriber" : `${paidPlan.name} plan`;

  return (
    <div className="app-shell">
      <header className="settings-header">
        <Link href="/" className="settings-back" aria-label="Back">←</Link>
        <h1 className="settings-title">Settings</h1>
      </header>

      <main className="settings-body">
        {/* Profile row */}
        <div className="settings-profile">
          <div className="settings-avatar" aria-hidden="true">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" className="settings-avatar-img" />
            ) : (
              <span>{name.trim().charAt(0).toUpperCase() || "N"}</span>
            )}
          </div>
          <div>
            <p className="settings-name">{name}</p>
            <p className="muted">{plan} · Your agent is offstage</p>
          </div>
        </div>

        <nav className="settings-jump" aria-label="Settings sections">
          <a href="#profile">Profile</a>
          <a href="#preferences">Preferences</a>
          <a href="#billing">Billing</a>
          <a href="#account">Account</a>
        </nav>

        <section className="settings-section" id="profile" aria-labelledby="profile-title">
          <h2 className="settings-group" id="profile-title">Profile</h2>
          <ProfileSettingsPanel />
          <EmailPasswordPanel email={email} />
        </section>

        <section className="settings-section" id="preferences" aria-labelledby="preferences-title">
          <h2 className="settings-group" id="preferences-title">Preferences</h2>
          <PreferencesPanel initial={prefs} />
          <section className="panel" id="emails">
            <h3>Emails about our next project</h3>
            <EmailChoicePanel source="settings" />
          </section>
          <Link href="/voices" className="panel" style={{ display: "block", textDecoration: "none" }}>
            <h3>Voices →</h3>
            <p className="muted">Add your own voices from provider code, hear every voice, set each show’s narrator, and manage your keys.</p>
          </Link>
        </section>

        <section className="settings-section" id="billing" aria-labelledby="billing-title">
          <h2 className="settings-group" id="billing-title">Billing</h2>
          <BillingPanel userId={session.user.id} planName={paidPlan.name} timezone={prefs.timezone} />
        </section>

        <section className="settings-section" id="account" aria-labelledby="account-title">
          <h2 className="settings-group" id="account-title">Account</h2>
          <AccountPanel version={version} />
          <DevicesPanel />
          {view.realRole !== "owner" ? <DeleteAccountPanel email={email} /> : (
            <section className="panel">
              <h3>Delete account</h3>
              <p className="muted">Owner accounts run the network, so they can&apos;t be deleted here. Hand off or delete its shows first.</p>
            </section>
          )}
          <p className="settings-version"><SignOutButton /> <span className="muted">NEON version {version}</span></p>
        </section>

        {view.realRole === "owner" ? <h2 className="settings-group settings-section">Running NEON</h2> : null}
        {view.realRole === "owner" ? <ViewAsSwitcher current={view.viewAs} /> : null}
        {isOwner ? (
          <Link href="/admin" className="panel" style={{ display: "block", textDecoration: "none" }}>
            <h2>Admin →</h2>
            <p className="muted">The network schedule, every show&apos;s Apple and Spotify links, genres, badges and plays.</p>
          </Link>
        ) : null}
        {isOwner ? <LiveProviderSettings /> : null}
        {isOwner ? <SettingsForm /> : null}
        {isOwner ? <HermesSettings /> : null}
        {isOwner ? (
          <p style={{ margin: "8px 0" }}>
            <Link href="/fact-check" className="btn secondary">Fact check test bench</Link>
          </p>
        ) : null}
        {isOwner ? <VoiceSettingsPanel /> : null}
        {isOwner ? <MachinesPanel /> : null}
        {/* These caps are the old plans': the memberships have their own. */}
        {isOwner && !memberships.live ? <LimitsPanel /> : null}
        {isOwner ? <TokenAdmin /> : null}
      </main>

    </div>
  );
}
