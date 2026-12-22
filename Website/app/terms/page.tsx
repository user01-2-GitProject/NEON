import Link from "next/link";

export const runtime = "nodejs";

export default function TermsPage() {
  return (
    <main className="container">
      <p><Link href="/">← NEON Podcasts</Link></p>
      <h1>Terms of Service</h1>
      <p>Last updated: December 21, 2026</p>

      <h2>Using NEON Podcasts</h2>
      <p>
        NEON Podcasts lets signed-in users create and manage podcast shows, briefings, episodes, follows, and API
        tokens for apps or agents. You must use the service lawfully, keep your account and tokens secure, and not
        use the service to abuse, disrupt, or gain unauthorized access to anyone else's data.
      </p>

      <h2>Your content</h2>
      <p>
        You are responsible for the content you submit or create, including show descriptions, briefings, scripts,
        and episodes. You must have the rights needed to provide that content. You retain responsibility for reviewing
        AI-generated scripts and audio before publishing or sharing them.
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

      <h2>NEON Light and NEON Glow subscriptions</h2>
      <p>
        NEON Light and NEON Glow are monthly subscriptions sold on this website at the price shown before you pay, plus
        any tax. Stripe processes the payment. A plan renews automatically each month until you cancel, and you can
        cancel anytime from the <Link href="/plans">Plans</Link> page; it stays on until the end of the month you paid
        for. Paid plans raise how many shows you can have and how many episodes you can make in 30 days, and add
        voices. We may change what a plan includes or its price, and we&apos;ll tell subscribers before a price change
        takes effect.
      </p>

      <h2>Accounts and deletion</h2>
      <p>
        Sign-in uses Google. You may revoke tokens in Settings and delete your account from the website or mobile app.
        Deletion is permanent and removes your account, tokens, subscriptions, shows, and related content. Owner
        accounts must transfer or delete shared shows before deletion.
      </p>

      <h2>Service changes</h2>
      <p>
        We may change, suspend, or discontinue features. We may restrict access when needed to protect the service or
        its users. These terms apply to your use of the service; continued use after an update means you accept the
        updated terms.
      </p>

      <h2>Contact</h2>
      <p>For questions about these terms, contact the NEON Podcasts team through the support contact published with the app listing.</p>
    </main>
  );
}
