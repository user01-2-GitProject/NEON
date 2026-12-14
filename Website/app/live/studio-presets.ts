import { initial, type Scene, type Item } from "@/lib/live-studio";

const host = (name: string, x: number, flip = false): Item => ({
  kind: "Character",
  name,
  x,
  y: 44,
  size: 103,
  flip,
  label: name === "Anchor" ? "Nova" : name === "Guest" ? "Rex" : undefined,
});
const prop = (name: string, x: number, size = 90, y = 60): Item => ({ kind: "Prop", name, x, y, size });
const screen = (name: string, x: number, y = 33, size = 100): Item => ({ kind: "Screen", name, x, y, size });

export const presets: Record<string, Scene> = {
  Newsroom: { backdrop: initial.backdrop, light: initial.light, desk: initial.desk, items: initial.items },
  Interview: {
    backdrop: "Skyline",
    light: "Golden hour",
    desk: "Travertine",
    items: [
      screen("Network ID", 50, 31, 80),
      host("Anchor", 29),
      host("Correspondent", 71),
      prop("Microphone", 36, 82, 55),
      prop("Microphone", 64, 82, 55),
      prop("Coffee", 21, 55, 59),
      prop("Papers", 74, 80, 55),
    ],
  },
  "Night shift": {
    backdrop: "Moonrise",
    light: "Golden hour",
    desk: "Onyx",
    items: [
      host("Analyst", 52),
      prop("Radio", 72, 120, 54),
      prop("Microphone", 44, 90, 54),
      prop("Coffee", 60, 60, 59),
      prop("Desk lamp", 24, 125, 51),
    ],
  },
  Roundtable: {
    backdrop: "Moonrise",
    light: "Golden hour",
    desk: "Travertine",
    items: [
      host("Correspondent", 26),
      host("Analyst", 50),
      host("Guest", 74, true),
      prop("Microphone", 33, 80, 55),
      prop("Microphone", 57, 80, 55),
      prop("Microphone", 81, 80, 55),
    ],
  },
  Briefing: {
    backdrop: "Skyline",
    light: "Golden hour",
    desk: "Travertine",
    items: [
      screen("Episode", 65, 33, 148),
      host("Correspondent", 29),
      prop("Microphone", 37, 86, 54),
      prop("Globe", 76, 117, 52),
    ],
  },
  "After hours": {
    backdrop: "Moonrise",
    light: "Golden hour",
    desk: "Travertine",
    items: [
      host("Anchor", 50),
      prop("Microphone", 42, 92, 54),
      prop("Papers", 55, 88, 55),
      prop("Clock", 73, 100, 55),
    ],
  },
  "Radio hour": {
    backdrop: "Radio hall",
    light: "Golden hour",
    desk: "Walnut",
    items: [
      host("Guest", 50),
      prop("Microphone", 43, 90, 54),
      prop("Coffee", 60, 60, 59),
      prop("Desk lamp", 24, 130, 51),
      prop("Clock", 77, 93, 56),
    ],
  },
  "Empty set": { backdrop: "Skyline", desk: "Open floor", light: "Daylight", items: [] },
};

export function snapshot(s: Scene): Scene {
  const { backdrop, items, desk, light, zoom, headline, caption, lowerThird } = s;
  return { backdrop, items, desk, light, zoom, headline, caption, lowerThird };
}
