"use client";

// Jimmy's play/pause morph, ported from his styled-components checkbox
// pattern to plain CSS (app/player.css): a hidden checkbox inside a label,
// triangle when unchecked, pause bars when checked, keyframes-fill scale
// animation on the swap. White icon, 45px, adapted to the site stack.

export default function PlayButton({
  playing,
  loading,
  onToggle,
  label,
  className,
}: {
  playing: boolean;
  loading?: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
}) {
  return (
    <label className={`play-button${className ? ` ${className}` : ""}`} data-playing={playing} aria-busy={loading}>
      <input
        type="checkbox"
        checked={playing}
        onChange={onToggle}
        aria-label={label}
      />
      <span className="play-button-icon" aria-hidden="true">
        <span className="play-button-triangle" />
        <span className="play-button-bar play-button-bar-left" />
        <span className="play-button-bar play-button-bar-right" />
      </span>
    </label>
  );
}
