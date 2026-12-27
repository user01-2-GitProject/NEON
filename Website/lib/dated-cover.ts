// Shows whose episodes each get the show's own episode art with the air date
// stamped on it ("DECEMBER 27, 2026"). The show's cover never changes; only
// the episode's picture does.
//
// To give another show dated covers: put its blank picture (a 1400 px square
// JPG with an empty space for the date) in public/dated-covers/ and add a line
// here. No imports: worker.ts reads this file on every one-minute tick.

export interface DatedCover {
  /** The blank picture, under public/. */
  template: string;
  /** Middle of the space for the date, in pixels of the picture. */
  x: number;
  y: number;
  /** Room for the date; the longest one ("SEPTEMBER 30, 2026") has to fit. */
  width: number;
  fontSize: number;
}

export const DATED_COVERS: Record<string, DatedCover> = {
  // 5W USA
  "77ca5686-7334-4202-bacd-028cd40be353": { template: "/dated-covers/5w-usa.jpg", x: 700, y: 522, width: 640, fontSize: 56 },
  // 5W Global
  "1136dc44-f883-4254-bd4f-e4c866ef88a9": { template: "/dated-covers/5w-global.jpg", x: 700, y: 455, width: 570, fontSize: 48 },
};

// Episodes still waiting for their dated cover: made ahead and waiting for
// their slot, or out in the last day. That's every way an episode can be
// published, so none of them needs its own code. A picture somebody uploaded is
// never replaced, and older episodes are left alone.
export const DATED_COVERS_DUE_SQL = `select e.id, e.show_id, s.timezone,
    case when e.status = 'scheduled' then e.scheduled_for else e.published_at end as airs_at
  from episodes e join shows s on s.id = e.show_id
  where e.show_id in (${Object.keys(DATED_COVERS).map((id) => `'${id}'`).join(", ")})
    and e.image_url is null and e.audio_url is not null
    and ((e.status = 'scheduled' and e.scheduled_for is not null)
      or (e.status = 'published' and e.published_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')))
  order by airs_at limit 4`;

export interface DatedCoverDue {
  id: string;
  show_id: string;
  timezone: string;
  airs_at: string;
}

/** The day the episode airs where the show is made: "DECEMBER 27, 2026". */
export function coverDate(airsAt: string, timeZone: string): string {
  return new Date(airsAt)
    .toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone })
    .toUpperCase();
}
