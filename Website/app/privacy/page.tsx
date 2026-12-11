import Link from "next/link";

export const runtime = "nodejs";

export default function PrivacyPage() {
  return (
    <main className="container">
      <p><Link href="/">← NEON Podcasts</Link></p>
      <h1>Privacy Policy</h1>
      <p>Last updated: December 7, 2026</p>

      <h2>What we collect</h2>
      <p>
        When you sign in with Google, NEON Podcasts receives your Google account email address and name; when you sign
        in with an emailed code, we receive the email address you enter. The account record uses your email to
        identify you. We also store API tokens issued for your app, devices, or agents, and
        content you create in the service, including shows, briefings, generated episodes, and follows.
      </p>

      <h2>Purchases</h2>
      <p>
        If you subscribe to NEON Glow in the Android app, Google Play handles the payment. We never see your card or
        billing details. Google Play gives us a purchase token, the product, and the subscription&apos;s status and
        renewal date, which we check with Google and store with your account so we can turn Glow on and off. We pass
        Google Play a one-way hash of your account id, not your email, so a purchase can be matched to your account.
      </p>

      <h2>Crash reports</h2>
      <p>
        The app and website send error reports (what went wrong, the screen, device and app version) to our error
        tracker so we can fix bugs. They don&apos;t include your listening history or the content of your shows.
      </p>

      <h2>How we use information</h2>
      <p>
        We use this information to authenticate you, provide the podcast and agent features you request, maintain
        your account, deliver your follows, and protect the service. AI is used to generate episode scripts and audio
        when you request generation. The generated content is stored as part of your account content.
      </p>

      <h2>Sharing and retention</h2>
      <p>
        We do not sell your personal information. We retain account data and content until you delete your account,
        unless a longer period is required to comply with law or resolve a security or abuse issue. Public shows and
        feeds may be accessible to people who have their links while they remain public.
      </p>

      <h2>Your choices</h2>
      <p>
        You can revoke API tokens in Settings. You can permanently delete your account from Settings on the website
        or from Settings in the mobile app. Account deletion removes your account, tokens, subscriptions, shows, and
        related content. Owner accounts must transfer or delete shared shows before deletion. Deleting your account
        doesn&apos;t cancel a NEON Glow subscription: cancel it in Google Play under Payments &amp; subscriptions.
      </p>

      <h2>Contact</h2>
      <p>For privacy questions, contact the NEON Podcasts team through the support contact published with the app listing.</p>
    </main>
  );
}
