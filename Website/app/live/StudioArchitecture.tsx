import type { Scene } from "@/lib/live-studio";
export const artworkPaths: Record<string, string> = {
  Skyline: "/brand/studio/skyline.webp",
  Moonrise: "/brand/studio/midnight.webp",
  "Radio hall": "/brand/studio/hall.webp",
  "Ground floor": "/brand/neon-banner-ground.webp",
  Observatory: "/brand/editorial-fillers/satellite-floor.webp",
  Atrium: "/brand/editorial-fillers/satellite-ground.webp",
  Monument: "/brand/editorial-fillers/deco-monument-tall.webp",
  Monogram: "/brand/neon-monogram.jpg",
};
export function Console({ desk }: Pick<Scene, "desk">) {
  if (desk === "Open floor") return null;
  return (
    <img
      draggable={false}
      alt=""
      src={desk === "Walnut" ? "/brand/studio/walnut.webp" : "/brand/studio/desk.webp"}
      data-desk={desk}
    />
  );
}
