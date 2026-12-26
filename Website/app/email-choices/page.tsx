import Link from "next/link";
import type { Metadata } from "next";
import { EmailLinkOptOut } from "@/components/EmailChoice";
import { EmailChoicePanel } from "@/components/EmailChoicePanel";
import { CONTACT_EMAIL } from "@/lib/contact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// no-referrer: the address of this page can hold someone's private opt-out link.
export const metadata: Metadata = { title: "Email choices | NEON", alternates: { canonical: "/email-choices" }, robots: { index: false }, referrer: "no-referrer" };

// The one place to get on or off the email list. Links in emails land here with
// ?t=, which takes the person off without a sign-in or another click.
export default async function EmailChoicesPage({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  const { t } = await searchParams;
  const token = Array.isArray(t) ? t[0] : t;
  return (
    <main className="container" style={{ maxWidth: 560 }}>
      <h1>Email choices</h1>
      <p>This is only about emails on the next big project from the people behind NEON. Sign-in codes and receipts aren&apos;t part of it.</p>
      <div className="panel">
        {token ? <EmailLinkOptOut token={token} /> : <EmailChoicePanel source="email-choices" />}
        <noscript>This page needs JavaScript. Or write to {CONTACT_EMAIL} and we&apos;ll take you off by hand.</noscript>
      </div>
      <p className="muted">What we keep and why is in the <Link href="/privacy#emails">Privacy Policy</Link>.</p>
    </main>
  );
}
