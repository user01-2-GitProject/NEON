export const builtins = {
  Character: ["Anchor", "Guest", "Correspondent", "Analyst"],
  Screen: ["Network ID", "Episode", "On air", "Studio clock", "Sound bars", "Headline", "Cover art"],
  Prop: ["Microphone", "Desk lamp", "Radio", "Globe", "Coffee", "Papers", "Camera", "Clock"],
  Backdrop: [
    "Skyline",
    "Moonrise",
    "Radio hall",
    "Ground floor",
    "Observatory",
    "Atrium",
    "Monument",
    "Monogram",
  ],
};
export type Kind = keyof typeof builtins;
export const lights = ["Daylight", "Golden hour", "Midnight", "Red velvet"] as const;
export const desks = ["Travertine", "Walnut", "Ivory", "Onyx", "Open floor"] as const;
export type Item = {
  kind: Exclude<Kind, "Backdrop">;
  name: string;
  x: number;
  y: number;
  size: number;
  angle?: number;
  flip?: boolean;
  locked?: boolean;
  hidden?: boolean;
  front?: boolean;
  label?: string;
};
export type Scene = {
  backdrop: string;
  items: Item[];
  light?: (typeof lights)[number];
  desk?: (typeof desks)[number];
  zoom?: number;
  headline?: string;
  caption?: string;
  lowerThird?: boolean;
};
export type Studio = Scene & {
  library: { kind: Kind; name: string; image: string }[];
  scenes?: { title: string; scene: Scene }[];
};

export const initial: Studio = {
  backdrop: "Skyline",
  library: [],
  light: "Golden hour",
  desk: "Travertine",
  items: [
    { kind: "Character", name: "Anchor", label: "Nova", x: 35, y: 43, size: 105 },
    { kind: "Character", name: "Guest", label: "Rex", x: 65, y: 43, size: 105 },
    { kind: "Prop", name: "Microphone", x: 41, y: 54, size: 88 },
    { kind: "Prop", name: "Microphone", x: 59, y: 54, size: 88 },
  ],
};

export const maxBytes = 1500000;
export function choices(set: Studio, kind: Kind) {
  return [...builtins[kind], ...set.library.filter((a) => a?.kind === kind).map((a) => a.name)];
}
function within(value: number, min: number, max: number) {
  return Number.isFinite(value) && value >= min && value <= max;
}
function short(value: unknown, length: number) {
  return value === undefined || (typeof value === "string" && value.length <= length);
}
function sceneValid(s: Scene, set: Studio): boolean {
  if (
    !s ||
    !Array.isArray(s.items) ||
    s.items.length > 24 ||
    !choices(set, "Backdrop").includes(s.backdrop) ||
    (s.light !== undefined && !lights.includes(s.light)) ||
    (s.desk !== undefined && !desks.includes(s.desk)) ||
    (s.zoom !== undefined && !within(s.zoom, 100, 160)) ||
    (s.lowerThird !== undefined && typeof s.lowerThird !== "boolean") ||
    !short(s.headline, 80) ||
    !short(s.caption, 48)
  )
    return false;
  return s.items.every(
    (i) =>
      Boolean(i) &&
      ["Character", "Screen", "Prop"].includes(i.kind) &&
      choices(set, i.kind).includes(i.name) &&
      within(i.x, 4, 96) &&
      within(i.y, 5, 95) &&
      within(i.size, 50, 180) &&
      (i.angle === undefined || within(i.angle, -180, 180)) &&
      short(i.label, 48) &&
      [i.locked, i.front, i.flip, i.hidden].every((v) => v === undefined || typeof v === "boolean"),
  );
}
export function valid(set: Studio): boolean {
  if (!Array.isArray(set?.library) || set.library.length > 64) return false;
  for (const a of set.library) {
    if (
      !a ||
      typeof a.kind !== "string" ||
      !Object.prototype.hasOwnProperty.call(builtins, a.kind) ||
      typeof a.name !== "string" ||
      !a.name.trim() ||
      a.name.length > 48 ||
      typeof a.image !== "string" ||
      !/^data:image\/(webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(a.image) ||
      (a.image.length - a.image.indexOf(",") - 1) % 4 !== 0 ||
      choices(set, a.kind).filter((n) => n === a.name).length !== 1
    )
      return false;
  }
  if (!sceneValid(set, set)) return false;
  if (set.scenes === undefined) return true;
  return (
    Array.isArray(set.scenes) &&
    set.scenes.length <= 12 &&
    set.scenes.every(
      (s) =>
        !!s &&
        typeof s.title === "string" &&
        !!s.title.trim() &&
        s.title.length <= 36 &&
        sceneValid(s.scene, set),
    ) &&
    new Set(set.scenes.map((s) => s.title)).size === set.scenes.length
  );
}
