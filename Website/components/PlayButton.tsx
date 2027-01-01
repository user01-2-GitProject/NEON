"use client";

// Jimmy's play/pause morph, ported from his styled-components checkbox
// pattern to plain CSS (app/player.css). Keep the native button semantics:
// playback is an action, not a form checkbox. The icon switches with the
// actual player state, using the same scale animation.

export default function PlayButton({
  playing,
  loading,
  onToggle,
  label,
  className,
  showSpinner = false,
}: {
  playing: boolean;
  loading?: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
  showSpinner?: boolean;
}) {
  return (
    <button type="button" className={`play-button${className ? ` ${className}` : ""}`} data-playing={playing} aria-busy={loading} aria-label={label} onClick={onToggle}>
      {showSpinner && loading && !playing ? <span className="episode-player-spinner" aria-hidden="true" /> : <span className="play-button-icon" aria-hidden="true">
        <span className="play-button-triangle" />
        <span className="play-button-bar play-button-bar-left" />
        <span className="play-button-bar play-button-bar-right" />
      </span>}
    </button>
  );
}
