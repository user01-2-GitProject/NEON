export default function StudioHost({ name, speaking }: { name: string; speaking: boolean }) {
  if (name === "Correspondent" || name === "Analyst")
    return (
      <span
        data-speaking={speaking}
        style={{
          display: "block",
          height: "100%",
          aspectRatio: "3/4",
          margin: "auto",
          background:
            'url("/brand/studio/guests.webp") ' +
            (name === "Analyst" ? "right" : "left") +
            " center / 200% 100% no-repeat",
        }}
      />
    );
  return (
    <img
      draggable={false}
      alt=""
      data-speaking={speaking}
      src={name === "Guest" ? "/brand/studio/rex.webp" : "/brand/studio/nova.webp"}
    />
  );
}
