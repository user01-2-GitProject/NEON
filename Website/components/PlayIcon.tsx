// Play triangle that morphs into pause bars (and back) instead of swapping.
// Both shapes stay mounted; CSS in app/player.css cross-fades and scales them.

export default function PlayIcon({ playing, size }: { playing: boolean; size: number }) {
  return (
    <svg className="play-icon" data-playing={playing} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path className="play-icon-triangle" fill="currentColor" d="M8 5v14l11-7z" />
      <path className="play-icon-bars" fill="currentColor" d="M6 5h4v14H6zM14 5h4v14h-4z" />
    </svg>
  );
}
