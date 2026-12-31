// Where the player sits on a computer screen, kept in the visitor's browser
// between visits. Whether it's open lasts only as long as the tab: a new visit
// starts small, so it never lies over the page before anyone has asked for it.
// public/widget.js does the same on other websites, on its own, because it can't
// share code with NEON's pages.

export const CORNERS = ["bottom-right", "bottom-left", "top-right", "top-left"] as const;
export type Corner = (typeof CORNERS)[number];
export type Place = { corner: Corner; open: boolean; queue: boolean };

const KEY = "neon-player-place";
export const FIRST_PLACE: Place = { corner: "bottom-right", open: false, queue: true };

export function readPlace(): Place {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Place>;
    return {
      corner: CORNERS.find((c) => c === saved.corner) ?? FIRST_PLACE.corner,
      open: sessionStorage.getItem(KEY) === "open",
      queue: saved.queue !== false,
    };
  } catch {
    return FIRST_PLACE;
  }
}

export function savePlace(place: Place) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ corner: place.corner, queue: place.queue }));
    sessionStorage.setItem(KEY, place.open ? "open" : "small");
  } catch { /* storage is off: it starts in its corner again */ }
}

type Box = { left: number; top: number; width: number; height: number };

/** The corner a dropped player belongs to. */
export function nearestCorner(box: Box, screen: { width: number; height: number }): Corner {
  const row = box.top + box.height / 2 < screen.height / 2 ? "top" : "bottom";
  return `${row}-${box.left + box.width / 2 < screen.width / 2 ? "left" : "right"}`;
}

/** Where an arrow key sends it, or null for any other key. */
export function cornerByKey(corner: Corner, key: string): Corner | null {
  const [row, side] = corner.split("-") as ["top" | "bottom", "left" | "right"];
  if (key === "ArrowUp") return `top-${side}`;
  if (key === "ArrowDown") return `bottom-${side}`;
  if (key === "ArrowLeft") return `${row}-left`;
  if (key === "ArrowRight") return `${row}-right`;
  return null;
}
