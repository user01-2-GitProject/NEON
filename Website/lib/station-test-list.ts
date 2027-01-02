// TEST ONLY. Two short reels and a pretend live moment, for the test copy
// (STATION_TEST in wrangler.jsonc, previews only). The tunes and effects are worked
// out by a small program and the voices are a stand-in, so none of this is NEON's
// sound. The files are in public/embed-files/station-test. All of it goes before
// the station does.
import type { StationCutIn, StationList, StationPiece } from "./station-clock";

const CUT_IN: StationPiece = {
    src: "/embed/live/audio/cut-in.mp3",
    seconds: 16,
    cues: [
      {at: 0, title: "Live from the studio", by: null, dj: null, kind: "live"},
    ],
  };

/** The pretend live moment comes round every five minutes, so it's easy to catch. */
const EVERY = 5 * 60_000;

export const TEST_LIST: StationList = {
  reels: [{
    src: "/embed/live/audio/reel-1.mp3",
    seconds: 140,
    cues: [
      {at: 0, title: "Dot Merriweather is talking", by: null, dj: "Dot Merriweather", kind: "talk"},
      {at: 14.8, title: "Milk Wagon Stomp", by: "The Depot Street Seven", dj: "Dot Merriweather", kind: "song"},
      {at: 59.6, title: "Dot Merriweather is talking", by: null, dj: "Dot Merriweather", kind: "talk"},
      {at: 79.0, title: "A NEON show goes here", by: null, dj: null, kind: "show"},
      {at: 92.8, title: "Dot Merriweather is talking", by: null, dj: "Dot Merriweather", kind: "talk"},
      {at: 103.2, title: "Porch Light Reel", by: "The Lower Fork Neighbors", dj: "Clem Purdy", kind: "song"},
    ],
  }, {
    src: "/embed/live/audio/reel-2.mp3",
    seconds: 156,
    cues: [
      {at: 0, title: "Beatrice Ashdown is talking", by: null, dj: "Beatrice Ashdown", kind: "talk"},
      {at: 13.9, title: "The Clue in the Cloakroom", by: "The Ashdown Parlor Orchestra", dj: "Beatrice Ashdown", kind: "song"},
      {at: 76.7, title: "Walt Kessler is talking", by: null, dj: "Walt Kessler", kind: "talk"},
      {at: 86.0, title: "Last Booth on the Left", by: "Walt Kessler Trio", dj: "Walt Kessler", kind: "song"},
      {at: 140.2, title: "Dot Merriweather is talking", by: null, dj: "Dot Merriweather", kind: "talk"},
    ],
  }],
  cutIns: (from, to) => {
    const found: StationCutIn[] = [];
    for (let at = from - (from % EVERY); at <= to; at += EVERY) found.push({ ...CUT_IN, starts_at: at });
    return found;
  },
};
