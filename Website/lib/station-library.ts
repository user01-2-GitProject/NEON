// The sounds a play order can use. TEST ONLY for now: these are the test copy's
// stand-ins. Real songs and voiced breaks will come from the audio store.
export type StationSound = { kind: "song" | "effect" | "talk"; title: string; by: string | null; dj: string | null; src: string; seconds: number; /** Songs only, so a DJ can find their own. */ genre?: string };

export const STATION_SOUNDS: StationSound[] = [
  { kind: "song", title: "Milk Wagon Stomp", by: "The Depot Street Seven", dj: null, src: "/embed/live/audio/song-milk-wagon-stomp.mp3", seconds: 47, genre: "swing" },
  { kind: "song", title: "Porch Light Reel", by: "The Lower Fork Neighbors", dj: null, src: "/embed/live/audio/song-porch-light-reel.mp3", seconds: 37, genre: "string band" },
  { kind: "song", title: "The Clue in the Cloakroom", by: "The Ashdown Parlor Orchestra", dj: null, src: "/embed/live/audio/song-clue-in-the-cloakroom.mp3", seconds: 65, genre: "orchestra" },
  { kind: "song", title: "Last Booth on the Left", by: "Walt Kessler Trio", dj: null, src: "/embed/live/audio/song-last-booth-on-the-left.mp3", seconds: 56, genre: "jazz" },
  { kind: "song", title: "Neon Skyline", by: "NEON test tune", dj: null, src: "/embed/live/audio/song-neon-skyline.mp3", seconds: 46, genre: "EDM" },
  { kind: "song", title: "Second Sunrise", by: "NEON test tune", dj: null, src: "/embed/live/audio/song-second-sunrise.mp3", seconds: 44, genre: "EDM" },
  { kind: "song", title: "Corner Store Halo", by: "NEON test tune", dj: null, src: "/embed/live/audio/song-corner-store-halo.mp3", seconds: 48, genre: "trap" },
  { kind: "song", title: "Slow Elevator", by: "NEON test tune", dj: null, src: "/embed/live/audio/song-slow-elevator.mp3", seconds: 44, genre: "trap" },
  { kind: "effect", title: "dial", by: null, dj: null, src: "/embed/live/audio/effect-dial.mp3", seconds: 4 },
  { kind: "effect", title: "morse-signature", by: null, dj: null, src: "/embed/live/audio/effect-morse-signature.mp3", seconds: 3 },
  { kind: "effect", title: "sting", by: null, dj: null, src: "/embed/live/audio/effect-sting.mp3", seconds: 4 },
  { kind: "effect", title: "door-knocks", by: null, dj: null, src: "/embed/live/audio/effect-door-knocks.mp3", seconds: 3 },
  { kind: "effect", title: "door-creak", by: null, dj: null, src: "/embed/live/audio/effect-door-creak.mp3", seconds: 3 },
  { kind: "effect", title: "typewriter", by: null, dj: null, src: "/embed/live/audio/effect-typewriter.mp3", seconds: 3 },
  { kind: "effect", title: "rain", by: null, dj: null, src: "/embed/live/audio/effect-rain.mp3", seconds: 3 },
  { kind: "effect", title: "record-crackle", by: null, dj: null, src: "/embed/live/audio/effect-record-crackle.mp3", seconds: 3 },
  { kind: "talk", title: "Dot Merriweather is talking", by: null, dj: "Dot Merriweather", src: "/embed/live/audio/talk-1.mp3", seconds: 9 },
  { kind: "talk", title: "Dot Merriweather is talking", by: null, dj: "Dot Merriweather", src: "/embed/live/audio/talk-2.mp3", seconds: 11 },
  { kind: "talk", title: "Beatrice Ashdown is talking", by: null, dj: "Beatrice Ashdown", src: "/embed/live/audio/talk-3.mp3", seconds: 11 },
  { kind: "talk", title: "Walt Kessler is talking", by: null, dj: "Walt Kessler", src: "/embed/live/audio/talk-4.mp3", seconds: 10 },
];

/** NEON's own shows a play order may ask for. Shows with dated news or prices stay
 * out, and so does Diamond Hands: only Jimmy or Matt can add that one. */
export const STATION_SHOWS = ["Booked and Cooked", "The Prompt Desk", "Never Hurt a Fly", "You Play To Win The Game", "Rarely Make History"];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const soundNamed = (kind: "song" | "effect", title: string) => STATION_SOUNDS.find((s) => s.kind === kind && same(s.title, title)) ?? null;
export const showNamed = (title: string) => STATION_SHOWS.find((s) => same(s, title)) ?? null;
export const talksBy = (dj: string) => STATION_SOUNDS.filter((s) => s.kind === "talk" && s.dj !== null && same(s.dj, dj));
