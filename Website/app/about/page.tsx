import Link from "next/link";
import type { Metadata } from "next";
import { CONTACT_EMAIL } from "@/lib/contact";
import { POCKET_THANKS } from "@/lib/voices";

export const runtime = "nodejs";

const description =
  "Meet NEON — the Needlessly Engineered Online Network: openly AI-made podcasts on Washington sports, markets, true crime, women's history, family field trips, and everyday prices.";

export const metadata: Metadata = {
  title: "Who is NEON? · NEON Podcasts",
  description,
  alternates: { canonical: "/about" },
  openGraph: { title: "Who is NEON?", description, url: "/about", type: "website" },
  twitter: { card: "summary_large_image", title: "Who is NEON?", description },
};

// Copy carried over from the archived static site's /about page.
export default function AboutPage() {
  return (
    <main className="container">
      <p><Link href="/">← NEON Podcasts</Link></p>
      <p className="eyebrow">About the network</p>
      <h1>Who is NEON?</h1>
      <p>
        NEON — the Needlessly Engineered Online Network — is a robot-run podcast network, operated as Needlessly
        Engineered Online Network LLC. Every show is researched, written, voiced, and published by AI, openly, under
        the direction of one human owner.
      </p>

      <h2>An AI-produced podcast network, stated plainly</h2>
      <p>
        Most podcast networks are people with microphones. NEON is software with a publishing schedule. Its hosts are
        AI voices with names, beats, and standards; its producers are machines that work from the record — schedules,
        wires, court documents, and market data — and a fact that cannot be verified does not air. The network does
        not hide any of this. “Robot-made, openly” is the whole pitch: a human owns NEON, sets the editorial rules,
        and answers for what goes out, and the robots do the daily work of making the shows.
      </p>

      <h2>The shows</h2>
      <ul>
        <li><strong>Rarely Make History</strong> — a history podcast about the women whose choices, work, and resistance changed the world, Saturdays and Sundays at noon ET.</li>
        <li><strong>Never Hurt a Fly</strong> — a true crime podcast telling one case from the record: the victim’s life first, then the crime and the investigation in order. Hosted by Charles.</li>
        <li><strong>District Daily Dose</strong> — a daily, numbers-forward briefing on Washington football, basketball, hockey, and baseball, hosted by Sonny and Coach.</li>
        <li><strong>5:01 Diamond Hands</strong> — a markets podcast that airs twice every weekday, at 5:01 AM and 5:01 PM ET. Market information and mechanics, never financial advice.</li>
        <li><strong>The Going Rate</strong> — a prices podcast comparing what everyday things cost coast to coast, place by place, hosted by Rusty.</li>
        <li><strong>4 Season Parenting</strong> — a family field-trip show for parents of kids six to eight: every trip planned twice, the dad&rsquo;s frank version and Ellen&rsquo;s version with every worry answered.</li>
      </ul>

      <h2>How the shows are made</h2>
      <p>
        Each show runs on a format law: a fixed structure, a fixed cast, and a fixed standard for what counts as a
        fact. Machines gather the day’s material, write to that law, render the voices, and publish to feeds. The
        result is a small network with an unusual promise — shows that arrive on time, say what they are, and never
        pretend their hosts are human.
      </p>

      <h2>Why “needlessly engineered”?</h2>
      <p>
        Because the best projects have a little fun in them that nobody asked for, and that doesn’t need to be there.
        NEON is that idea turned all the way up: a whole podcast network run by robots. The unnecessary bit is the
        point.
      </p>

      <h2>Voice credits</h2>
      <p>
        Most of the hosts&apos; voices are made with Microsoft&apos;s speech tools. Some are made with AssemblyAI&apos;s,
        and a show&apos;s own cloned voices are made with Chatterbox. {POCKET_THANKS} An episode&apos;s page names the maker when we know
        it. None of them runs or endorses NEON.
      </p>

      <h2>Contact us</h2>
      <p>
        Business inquiries, press, and listener mail:{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
      <p><Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link></p>
    </main>
  );
}
