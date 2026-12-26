import Link from "next/link";
import FollowButton from "@/components/FollowButton";
import OfficialBadge from "@/components/OfficialBadge";
import { GENRES } from "@/lib/genres";
import "../../[show]/genre.css";
import Edged from "../Edged";
import { THICK } from "../thick";

const SHOWS = [
  ["1136dc44-f883-4254-bd4f-e4c866ef88a9", "5W Global", "3 episodes"],
  ["77ca5686-7334-4202-bacd-028cd40be353", "5W USA", "3 episodes"],
  ["2caa1489-b729-49eb-8dfd-5213b204f44f", "Booked and Cooked", "11 episodes"],
];

// Mock only, never merged: the All page with a few shows, before and after.
export default async function Screen({ searchParams }: { searchParams: Promise<{ look?: string }> }) {
  const thick = (await searchParams).look === "old";
  return (
    <main className="genre-page browse-page" data-desk="all">
      <Edged thick={thick} />
      <style>{THICK + `.genre-hero{min-height:0!important;padding:1.25rem 0 1rem!important}.genre-hero h1{font-size:2.5rem!important}.browse-grid-art{aspect-ratio:var(--art,1)!important;object-position:top}@media(max-width:600px){:root{--art:16/9}}@media(min-width:601px){:root{--art:9/2}.genre-hero{display:none!important}.genre-content{border:0!important;padding-top:.75rem!important}.browse-grid{margin-top:.75rem!important}.browse-grid-caption{padding-top:.5rem!important}.browse-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}}html,.genre-tags{scrollbar-width:none}`}</style>
      <header className="genre-hero"><div className="genre-hero-copy"><h1>All shows</h1></div></header>
      <section className="genre-content">
        <nav className="genre-tags">
          <Link className="genre-tag genre-tag-active" href="/browse">All genres</Link>
          {GENRES.map((g) => <Link key={g.slug} className="genre-tag" href={`/browse?genre=${g.slug}`}>{g.heading ?? g.label}</Link>)}
        </nav>
        <ul className="browse-grid">
          {SHOWS.map(([id, title, count]) => (
            <li className="browse-grid-card" key={id}>
              <img className="browse-grid-art" src={`https://needlesslyengineeredonlinenetwork.com/art/${id}`} alt="" />
              <div className="browse-grid-caption">
                <span className="browse-grid-title show-title-text"><OfficialBadge size={22} />{title}</span>
                <span className="browse-grid-meta">{count}</span>
              </div>
              <div className="browse-grid-actions">
                <Link href="#" className="browse-grid-listen">Listen</Link>
                <FollowButton showId={id} initialFollowing={false} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
