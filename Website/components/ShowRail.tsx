import Image from "next/image";
import Link from "next/link";
import OfficialBadge from "@/components/OfficialBadge";

export type RailCard = {
  id: string;
  href: string;
  title: string;
  meta: string;
  image: string;
  official: boolean;
};

// A horizontal, scroll-snap shelf. Server-rendered: no client JS, so the
// cards and their links work before hydration and on slow devices.
export default function ShowRail({
  id,
  title,
  href,
  cards,
  empty,
}: {
  id: string;
  title: string;
  href?: string;
  cards: RailCard[];
  empty?: string;
}) {
  return (
    <section className="show-rail" aria-labelledby={`${id}-heading`}>
      <div className="rail-heading">
        <h2 id={`${id}-heading`}>{title}</h2>
        {href ? <Link href={href} className="rail-more">See all →</Link> : null}
      </div>
      {cards.length === 0 ? (
        <p className="muted rail-empty">{empty ?? "Nothing here yet."}</p>
      ) : (
        <div className="rail-track" role="list">
          {cards.map((card) => (
            <Link href={card.href} className="rail-card" key={card.id} role="listitem">
              <Image
                className="rail-card-art"
                src={card.image}
                alt=""
                width={320}
                height={320}
                unoptimized
              />
              <h3 className={`rail-card-title ${card.href.startsWith("/shows/") ? "show-title-text" : "episode-title-text"}`}>
                {card.official ? <OfficialBadge size={20} /> : null}
                <span>{card.title}</span>
              </h3>
              <p className="muted rail-card-meta show-title-text">{card.meta}</p>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
