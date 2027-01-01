import Link from "next/link";
import { EmailChoicePanel } from "@/components/EmailChoicePanel";
import { CONTACT_EMAIL, OPERATOR } from "@/lib/contact";
import { CONSENT_TEXT } from "@/lib/email-list";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Privacy Policy | NEON", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <main className="container">
      <p><Link href="/">← NEON Podcasts</Link></p>
      <h1>Privacy Policy</h1>
      <p>Last updated: December 31, 2026</p>

      <section className="panel" aria-label="The short version">
        <h2>The short version</h2>
        <ul>
          <li>We use your email to run your account.</li>
          <li>Sign-up has a pre-checked box to hear about our next big project. Uncheck it and we don&apos;t keep your email for that. You can leave with one click, right below.</li>
          <li>We never sell your information.</li>
          <li>You can delete your account yourself, anytime. The shows you made stay with NEON, including any cloned voices in them.</li>
        </ul>
      </section>

      <h2 id="emails">Emails about our next project</h2>
      <p>
        We keep a separate list of people who want to hear about the next big project from the people behind NEON. The
        sign-up form has a pre-checked box that says: &ldquo;{CONSENT_TEXT}&rdquo; Leave it checked and you are on the
        list; uncheck it and you are not, and we don&apos;t keep your email for that. Saying no changes nothing about
        your account.
      </p>
      <p>
        For that list we keep your email address, when and where you joined, and the words you agreed to. If you say no
        or leave, we keep your address marked &ldquo;off&rdquo; so we don&apos;t ask or email you again. We don&apos;t
        sell the list or give it to anyone for their own use. If we use a mailing company to send the emails, it gets the
        addresses only to send them for us. Every email will have a link that takes you off as soon as you open it, with
        no sign-in.
      </p>
      <div className="panel">
        <EmailChoicePanel source="privacy" />
      </div>

      <h2>What we collect</h2>
      <p>
        When you sign in with Google, NEON Podcasts receives your Google account email address, name and profile
        picture; when you sign in with an emailed code, we receive the email address you enter. The account record uses
        your email to identify you. We also store API tokens issued for your app, devices, or agents, and content you
        create in the service, including shows, briefings, generated episodes, and follows.
      </p>
      <p>Depending on what you use, we also keep:</p>
      <ul>
        <li>the display name, username and picture you add to your profile;</li>
        <li>the time zone and notification choice you set in Settings;</li>
        <li>the id of the Google account you sign in with, so changing your email doesn&apos;t lock you out;</li>
        <li>keys you save for AI voice services, used only to make your own audio;</li>
        <li>messages you post in Live chat, which other people can see, for about 3 days;</li>
        <li>a notification address for your phone, if you turn on notifications in the app;</li>
        <li>recordings you upload to clone a voice (see below).</li>
      </ul>

      <h2>Cloned voices</h2>
      <p>
        If you upload a recording to clone a voice, you confirm that the person speaking agreed. We keep the recording to
        make that show&apos;s audio, and a record of who confirmed the agreement and when. We don&apos;t use it to
        identify anyone. Removing the voice from the show deletes the recording. Episodes already made with it
        stay, and so does the record of the agreement.
      </p>
      <p>
        <strong>If you delete your account and leave a cloned voice in a show, the voice and its recording stay with NEON
        along with the show</strong>, and NEON could use them for new episodes of it. Remove the voice first if you
        don&apos;t want that. The person whose voice it is can write to us at any time to have it deleted.
      </p>

      <h2>Listening</h2>
      <p>
        We count plays. When an episode starts, we turn the listener&apos;s internet address and browser type into a
        scrambled code, so one person counts once a day, and store that code with the episode, the day and the app used.
        We don&apos;t store the internet address itself with the play, or link plays to your account.
      </p>

      <h2>Cookies and this browser</h2>
      <p>
        We use cookies to keep you signed in and to remember your choices. Your browser also keeps drafts, such as a show
        idea you haven&apos;t finished. Every page loads Google Tag Manager, which can run Google&apos;s measurement tools to
        show us how the site is used; Google may receive your internet address and the pages you visit, and may set
        cookies. The home page plays a video from YouTube,
        so Google may receive your internet address and set its own storage when it loads.
      </p>
      <p>
        Your browser also keeps the episode you were playing, how far you got and where you put the player, so you can
        carry on later. That stays in your browser. NEON players on other websites keep the same kind of note there, in
        your browser, and send us nothing but the play counted above.
      </p>

      <h2>Purchases</h2>
      <p>
        If you buy a paid plan, Stripe handles the payment on its own pages. We never see your full card
        number. We give Stripe your email address and account id so a payment can be matched to your account, and Stripe
        gives us your plan, its status and its renewal date, which we store with your account.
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
        when you request generation. The generated content is stored as part of your account content. We use your email
        for news about our next project only if you said yes to it.
      </p>

      <h2>Companies that help us run NEON</h2>
      <ul>
        <li>Cloudflare hosts the website, the database, the audio files and our sign-in emails.</li>
        <li>Google handles Google sign-in, site measurement and the YouTube video on the home page.</li>
        <li>Stripe handles payments.</li>
        <li>Sentry receives crash reports.</li>
        <li>
          OpenRouter and the AI models it connects to receive your show&apos;s setup and briefings to write and check
          scripts. The voice service your show uses (Microsoft, OpenAI, ElevenLabs, AssemblyAI or Fish Audio) receives
          the script to read it aloud.
        </li>
      </ul>
      <p>These companies may handle information in the United States and other countries.</p>

      <h2>Sharing and retention</h2>
      <p>
        We do not sell your personal information. We retain account data and content until you delete your account, and shows
        after that (see &ldquo;Your choices&rdquo;), unless a longer period is required to comply with law or resolve a security or abuse issue. Public shows and
        feeds may be accessible to people who have their links while they remain public.
      </p>

      <h2>Your choices</h2>
      <p>
        You can get on or off the email list with one click on this page, in Settings, or
        on <Link href="/email-choices">Email choices</Link>. You can revoke API tokens in Settings. You can permanently
        delete your account from Settings on the website or from Settings in the mobile app. Account deletion removes your
        account, profile, tokens, saved keys, follows, Live chat messages, and your place on the email list. Deleting your account also cancels a plan you bought on this website right away.
      </p>
      <p>
        <strong>The shows you made stay with NEON</strong>, with their episodes, scripts, art, audio and any cloned
        voices still in them, but no longer linked to your account. If one has personal information in it that you want removed, write to us. Copies of your
        data can also stay in our nightly safety backups after you delete your account.
      </p>
      <p>
        You can download a copy of your information from Settings on the website. You can also ask us for one, or to correct or delete it, by writing to the address below.
        Depending on where you live, the law may give you more rights, including complaining to your data protection
        authority.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        When we change this policy we update the date at the top. If we want to use your information for something new, we
        will tell you first, and ask when the law requires it.
      </p>

      <h2>Contact</h2>
      <p>
        NEON Podcasts is run by {OPERATOR}. For privacy questions, write
        to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </main>
  );
}
