import { builtins } from "@/lib/live-studio";

export default function StudioProp({ name }: { name: string }) {
  const index = builtins.Prop.indexOf(name);
  return (
    <span
      aria-hidden
      style={{
        display: "block",
        width: "100%",
        height: "100%",
        backgroundImage: 'url("/brand/studio/props.webp")',
        backgroundRepeat: "no-repeat",
        backgroundSize: "400% 200%",
        backgroundPosition: ((index % 4) * 100) / 3 + "% " + (index >= 4 ? 100 : 0) + "%",
        transform: name === "Papers" ? "translateY(34%) scaleY(.23)" : undefined,
      }}
    />
  );
}
