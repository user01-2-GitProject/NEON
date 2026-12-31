import Link from "next/link";
import { CONTACT_EMAIL, OPERATOR } from "@/lib/contact";

export const runtime = "nodejs";
export const metadata = { title: "Terms of Service | NEON", alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return (
    <main className="container">
      <p><Link href="/">← NEON Podcasts</Link></p>
      <h1>Terms of Service</h1>
      <p>Last updated: December 31, 2026</p>

      <h2>Using NEON Podcasts</h2>
      <p>
        NEON Podcasts is run by {OPERATOR}. NEON Podcasts lets signed-in users create and manage podcast shows, briefings, episodes, follows, and API
        tokens for apps or agents. You must use the service lawfully, keep your account and tokens secure, and not
        use the service to abuse, disrupt, or gain unauthorized access to anyone else's data.
      </p>

      <h2>Your content</h2>
      <p>
        You are responsible for the content you submit or create, including show descriptions, briefings, scripts,
        and episodes. You must have the rights needed to provide that content. You retain responsibility for reviewing
        AI-generated scripts and audio before publishing or sharing them.
      </p>

      <h2 id="your-shows">Your shows if you leave</h2>
      <p>
        If you delete your account, the shows you made stay with NEON and become NEON&apos;s: their names, descriptions,
        art, scripts, episodes and audio. When you delete your account you transfer your rights in them to {OPERATOR}.
        Where the law doesn&apos;t allow that transfer, you give NEON permanent permission, free of charge, to keep,
        publish, change and use them. NEON may keep them up, carry them on, or take them down. You won&apos;t be able to
        change or remove them afterwards. Cloned voices left in a
        show stay with it, and NEON may use them for new episodes of that show. You can remove a cloned voice before you
        delete your account, and the person whose voice it is can ask us to delete it at any time. We say this again before you delete.
      </p>

      <h2>AI-generated audio</h2>
      <p>
        NEON may use AI to generate episode scripts and audio at your request. AI output can be incomplete or
        inaccurate. You are responsible for checking it and for how you publish or use it.
      </p>

      <h2>Shows that go inactive or are disabled</h2>
      <p>
        If a show stops publishing for a long time, or an account or show is disabled for breaking these terms, NEON
        may pause, unlist, archive, or remove that show and its feed. What happens to ownership of an inactive
        show&apos;s content is still being decided and this section will be updated before it applies.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Don&apos;t use NEON to post content that is illegal, infringes someone else&apos;s rights, harasses or
        impersonates people, or tries to mislead listeners about what is real. Don&apos;t try to break, overload, or
        reverse-engineer the service. We may remove content or suspend accounts that break these rules.
      </p>

      <h2>No warranty</h2>
      <p>
        NEON is provided &quot;as is&quot; and &quot;as available&quot;, without warranties of any kind, express or
        implied, including fitness for a particular purpose, accuracy, and non-infringement. We don&apos;t promise the
        service will be uninterrupted, error-free, or that episodes will publish on schedule.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the fullest extent the law allows, NEON and the people who run it are not liable for indirect, incidental,
        special, consequential, or punitive damages, or for lost profits, data, or goodwill, arising from your use of
        the service. Where liability can&apos;t be excluded, it is limited to the amount you paid NEON in the twelve
        months before the claim, or $100 if you paid nothing.
      </p>

      <h2>Paid plans</h2>
      <p>
        If you buy a paid plan, it is a monthly subscription at the price shown before you pay, plus
        any tax. Stripe processes the payment. A plan renews automatically each month until you cancel, and you can
        cancel anytime from the <Link href="/plans">Plans</Link> page; it stays on until the end of the month you paid
        for. Paid plans raise how many shows you can have and how long an episode can be, and add premium episodes
        each month; the Plans page says what each one includes. A standard episode is researched and written by free AI and
        may wait in line. A premium episode is researched and written by AI that NEON pays for and doesn&apos;t wait in
        that line. Both use the same free voices unless your plan says otherwise. Premium episodes start over each month on the day your
        plan started, and ones you don&apos;t use don&apos;t carry over. We may change what a plan includes or its price, and we&apos;ll tell subscribers before a price change
        takes effect.
      </p>

      <h2>Emails about our next project</h2>
      <p>
        Agreeing to these terms does not sign you up for marketing email. The sign-up form has a pre-checked box to
        hear about the next big project from the people behind NEON; uncheck it and we don&apos;t keep your email for
        that. Saying no changes nothing about your account, and you can
        leave with one click from any of those emails or on <Link href="/email-choices">Email choices</Link>. The details
        are in the <Link href="/privacy#emails">Privacy Policy</Link>.
      </p>

      <h2>Accounts and deletion</h2>
      <p>
        You sign in with Google, or with a code we email you in the mobile app. You may revoke tokens in Settings and delete your account from the website or mobile app.
        Deletion is permanent and removes your account, tokens and follows, but not the shows you made: see
        &ldquo;Your shows if you leave&rdquo; above. The <Link href="/privacy">Privacy Policy</Link> says what can stay in
        backups.
      </p>

      <h2>Service changes</h2>
      <p>
        We may change, suspend, or discontinue features. We may restrict access when needed to protect the service or
        its users. These terms apply to your use of the service; continued use after an update means you accept the
        updated terms.
      </p>

      <h2>Contact</h2>
      <p>For questions about these terms, write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
    </main>
  );
}
