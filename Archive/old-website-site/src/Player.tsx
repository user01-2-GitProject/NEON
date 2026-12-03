/* In-site audio player (Jimmy, 2026-11-26: "a play button next to the
   episodes and shows that would begin playing the podcast").

   One shared <audio> element for the whole page, owned by
   PlayerProvider, replaces the per-row native players. Every play
   button drives it, and a bottom bar shows what is playing with
   pause, skip, seek and speed. Fully static: audio streams straight
   from the network's own feed files (allowlisted by isNetworkMediaUrl),
   with no backend.

   Each page is its own document, so audio stops when a visitor moves to
   another page. The episode, position and speed are saved to
   sessionStorage, and the next page offers them back in the bar,
   paused at the same spot (browsers block autoplay, so a tap resumes).

   Telemetry keeps the old player's contract: episode_play fires once
   per episode per page load, episode_play_failed carries the MediaError
   code (2 network, 3 decode, 4 not supported), and episode_play_ended
   fires once per episode per page load when playback reaches the end —
   plays vs. ended per show is the on-site completion rate.
   episode_play_abandoned fires once per played episode that stops
   without ending, carrying how far the visitor got. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isNetworkMediaUrl } from './lib/format'
import { clampTime, formatClock, nextRate, parseSaved, SAVED_KEY, SKIP_BACK_SECS, SKIP_FORWARD_SECS, type Track } from './lib/player'
import { PlayerContext, usePlayer } from './lib/player-context'
import { recordEvent, recordPlayAbandoned } from './telemetry'

function readSaved() {
  try {
    return parseSaved(sessionStorage.getItem(SAVED_KEY), isNetworkMediaUrl)
  } catch {
    return null
  }
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const saved = useMemo(() => readSaved(), [])
  const [track, setTrack] = useState<Track | null>(saved?.track ?? null)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [time, setTime] = useState(saved?.time ?? 0)
  const [duration, setDuration] = useState(NaN)
  const [rate, setRate] = useState(saved?.rate ?? 1)
  const pendingSeek = useRef<number | null>(saved?.time ?? null)
  const playedThisLoad = useRef(new Set<string>())
  const endedThisLoad = useRef(new Set<string>())
  const lastSave = useRef(0)

  const save = useCallback((t: Track | null, at: number, r: number) => {
    try {
      if (t) sessionStorage.setItem(SAVED_KEY, JSON.stringify({ track: t, time: at, rate: r }))
      else sessionStorage.removeItem(SAVED_KEY)
    } catch {
      /* Storage unavailable (private mode): resume-across-pages is a nicety. */
    }
  }, [])

  /* Only episodes that played this load can be abandoned, never an
     ended one; the position is read before the stop clears the source. */
  const recordAbandoned = useCallback(
    (reason: 'closed' | 'pagehide' | 'switched') => {
      if (!track || !playedThisLoad.current.has(track.src) || endedThisLoad.current.has(track.src)) return
      recordPlayAbandoned(
        track.src,
        track.show,
        Math.round(audioRef.current?.currentTime ?? 0),
        Number.isFinite(duration) ? Math.round(duration) : null,
        reason,
      )
    },
    [track, duration],
  )

  /* A restored track is loaded into the element (metadata only) so the
     bar can show its length and seek before the visitor presses play. */
  useEffect(() => {
    const a = audioRef.current
    if (!a || !saved) return
    a.preload = 'metadata'
    a.src = saved.track.src
    a.playbackRate = saved.rate
  }, [saved])

  const playTrack = useCallback(
    (next: Track) => {
      const a = audioRef.current
      if (!a) return
      if (track && track.src === next.src && a.src) {
        if (a.paused) void a.play().catch(() => setPlaying(false))
        else a.pause()
        return
      }
      /* Switching ends the old episode's listen here, not on pagehide. */
      if (track && track.src !== next.src) recordAbandoned('switched')
      pendingSeek.current = null
      a.src = next.src
      a.playbackRate = rate
      setTrack(next)
      setTime(0)
      setDuration(NaN)
      setLoading(true)
      save(next, 0, rate)
      void a.play().catch(() => {
        setLoading(false)
        setPlaying(false)
      })
    },
    [track, rate, save, recordAbandoned],
  )

  const toggle = useCallback(() => {
    const a = audioRef.current
    if (!a || !track) return
    if (a.paused) void a.play().catch(() => setPlaying(false))
    else a.pause()
  }, [track])

  const seekTo = useCallback((target: number) => {
    const a = audioRef.current
    if (!a) return
    const t = clampTime(target, a.duration)
    a.currentTime = t
    setTime(t)
  }, [])

  const skip = useCallback((delta: number) => {
    const a = audioRef.current
    if (a) seekTo(a.currentTime + delta)
  }, [seekTo])

  const cycleRate = useCallback(() => {
    const r = nextRate(rate)
    setRate(r)
    if (audioRef.current) audioRef.current.playbackRate = r
    save(track, audioRef.current?.currentTime ?? 0, r)
  }, [rate, track, save])

  const close = useCallback(() => {
    recordAbandoned('closed')
    const a = audioRef.current
    if (a) {
      a.pause()
      a.removeAttribute('src')
      a.load()
    }
    setTrack(null)
    setPlaying(false)
    setLoading(false)
    save(null, 0, rate)
  }, [rate, save, recordAbandoned])

  /* Lock-screen and headset controls. */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    if (!track) {
      ms.metadata = null
      return
    }
    ms.metadata = new MediaMetadata({
      title: track.title,
      artist: track.showName,
      album: 'Needlessly Engineered Online Network',
      artwork: track.art ? [{ src: track.art, sizes: '512x512' }] : [],
    })
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => void audioRef.current?.play()],
      ['pause', () => audioRef.current?.pause()],
      ['seekbackward', () => skip(-SKIP_BACK_SECS)],
      ['seekforward', () => skip(SKIP_FORWARD_SECS)],
      ['seekto', (d) => d.seekTime != null && seekTo(d.seekTime)],
    ]
    for (const [action, handler] of handlers) {
      try {
        ms.setActionHandler(action, handler)
      } catch {
        /* Action not supported in this browser. */
      }
    }
  }, [track, skip, seekTo])

  /* The bar reserves its own height so the footer never hides under it. */
  useEffect(() => {
    document.body.classList.toggle('has-player', track != null)
  }, [track])

  /* Save the position on the way out, so the next page can offer it. */
  useEffect(() => {
    const onHide = () => {
      recordAbandoned('pagehide')
      save(track, audioRef.current?.currentTime ?? 0, rate)
    }
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [track, rate, save, recordAbandoned])

  const api = useMemo(() => ({ track, playing, loading, playTrack }), [track, playing, loading, playTrack])

  return (
    <PlayerContext.Provider value={api}>
      {children}
      <audio
        ref={audioRef}
        preload="none"
        onPlay={() => {
          setPlaying(true)
          if (track && !playedThisLoad.current.has(track.src)) {
            playedThisLoad.current.add(track.src)
            recordEvent('episode_play', { show: track.show })
          }
        }}
        onPlaying={() => setLoading(false)}
        onWaiting={() => setLoading(true)}
        onPause={() => {
          setPlaying(false)
          setLoading(false)
          /* close() pauses and then clears the source; don't re-save
             the episode it just dismissed. */
          if (!audioRef.current?.getAttribute('src')) return
          save(track, audioRef.current?.currentTime ?? 0, rate)
        }}
        onEnded={(e) => {
          setPlaying(false)
          save(track, 0, rate)
          /* Completion: one ended event per episode per page load, so a
             replay after the end cannot flood the 50-event buffer.
             durationSeconds is the finished episode's length; no title
             is recorded. Only episodes that recorded a play can end. */
          if (track && playedThisLoad.current.has(track.src) && !endedThisLoad.current.has(track.src)) {
            endedThisLoad.current.add(track.src)
            const duration = e.currentTarget.duration
            recordEvent('episode_play_ended', {
              show: track.show,
              ...(Number.isFinite(duration) ? { durationSeconds: Math.round(duration) } : {}),
            })
          }
        }}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration)
          if (pendingSeek.current != null) {
            e.currentTarget.currentTime = clampTime(pendingSeek.current, e.currentTarget.duration)
            pendingSeek.current = null
          }
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime
          /* Bolt: the bar shows whole seconds — formatClock floors,
             and the seek slider steps by 1s — but timeupdate fires
             ~4x/sec while playing, and every event stored a new float
             and re-rendered the provider + bar for a time nobody can
             see change. Only store the new time when its whole second
             moved; returning the previous value bails out of the
             re-render, so playback costs ~1 render/sec instead of ~4.
             The 5-second position save below still uses the raw time,
             so resume-across-pages keeps sub-second precision. */
          setTime((prev) => (Math.floor(t) === Math.floor(prev) ? prev : t))
          const now = Date.now()
          if (now - lastSave.current > 5000) {
            lastSave.current = now
            save(track, t, rate)
          }
        }}
        onError={(e) => {
          setLoading(false)
          setPlaying(false)
          if (track && e.currentTarget.getAttribute('src')) recordEvent('episode_play_failed', { show: track.show, code: e.currentTarget.error?.code ?? 0 })
        }}
      />
      {track && (
        <PlayerBar
          track={track}
          playing={playing}
          loading={loading}
          time={time}
          duration={duration}
          rate={rate}
          onToggle={toggle}
          onSkip={skip}
          onSeek={seekTo}
          onRate={cycleRate}
          onClose={close}
        />
      )}
    </PlayerContext.Provider>
  )
}

function PlayerBar(props: {
  track: Track
  playing: boolean
  loading: boolean
  time: number
  duration: number
  rate: number
  onToggle: () => void
  onSkip: (delta: number) => void
  onSeek: (t: number) => void
  onRate: () => void
  onClose: () => void
}) {
  const { track, playing, loading, time, duration, rate } = props
  const known = Number.isFinite(duration) && duration > 0
  return (
    <section className="player-bar" aria-label="Now playing">
      <div className="player-inner">
        {track.art && <img src={track.art} alt="" className="player-art" />}
        <div className="player-info">
          <p className="player-title">{track.title}</p>
          <p className="player-show">
            <a href={`/shows/${track.show}/`}>{track.showName}</a>
            {/* The buffering note is a live status (role="status"): the
                bar is the one shared place that says the episode is
                still loading, and without a live region a screen reader
                hears nothing between pressing play and hearing audio —
                the play button's label stays "Play …" until playback
                starts. The " · " separator stays outside the span so
                the announced text is exactly "Loading…". */}
            {loading && (
              <>
                {' · '}
                <span role="status">Loading…</span>
              </>
            )}
          </p>
        </div>
        <div className="player-controls">
          <button type="button" className="player-btn" onClick={() => props.onSkip(-SKIP_BACK_SECS)} aria-label={`Back ${SKIP_BACK_SECS} seconds`}>
            −{SKIP_BACK_SECS}
          </button>
          {/* Toggle button: aria-pressed exposes the playing state, as
              on the episode-row buttons — the label alone flips
              Play/Pause, which announces the action but not the state. */}
          <button
            type="button"
            className="player-btn player-main"
            onClick={props.onToggle}
            aria-label={playing ? `Pause ${track.title}` : `Play ${track.title}`}
            aria-pressed={playing}
          >
            <PlayGlyph playing={playing} />
          </button>
          <button type="button" className="player-btn" onClick={() => props.onSkip(SKIP_FORWARD_SECS)} aria-label={`Forward ${SKIP_FORWARD_SECS} seconds`}>
            +{SKIP_FORWARD_SECS}
          </button>
          <button type="button" className="player-btn" onClick={props.onRate} aria-label={`Playback speed ${rate}×, change speed`}>
            {rate}×
          </button>
        </div>
        <div className="player-seek">
          <span className="player-time">{formatClock(time)}</span>
          <input
            type="range"
            min={0}
            max={known ? duration : 0}
            step={1}
            value={known ? Math.min(time, duration) : 0}
            disabled={!known}
            onChange={(e) => props.onSeek(Number(e.currentTarget.value))}
            aria-label="Seek"
            aria-valuetext={`${formatClock(time)} of ${known ? formatClock(duration) : 'unknown length'}`}
          />
          <span className="player-time">{known ? formatClock(duration) : '–:––'}</span>
        </div>
        <button type="button" className="player-btn player-close" onClick={props.onClose} aria-label="Close player">
          ×
        </button>
      </div>
    </section>
  )
}

export function PlayGlyph({ playing }: { playing: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">
      {playing ? <path d="M6 5h4v14H6zM14 5h4v14h-4z" /> : <path d="M7 4.5v15l12.5-7.5z" />}
    </svg>
  )
}

/* The play button beside an episode. Pressing it starts the episode in
   the bar; pressing it again (or on the playing episode) pauses. */
export function EpisodePlayButton({ track, label }: { track: Track; label: string }) {
  const { track: current, playing, loading, playTrack } = usePlayer()
  const isCurrent = current?.src === track.src
  const active = isCurrent && playing
  return (
    <button
      type="button"
      className={`episode-play${isCurrent ? ' episode-play--current' : ''}`}
      onClick={() => playTrack(track)}
      aria-label={`${active ? 'Pause' : 'Play'} ${label}`}
      aria-pressed={active}
      data-track={track.src}
    >
      <PlayGlyph playing={active} />
      <span>{active ? 'Pause' : isCurrent && loading ? 'Loading…' : isCurrent ? 'Resume' : 'Play'}</span>
    </button>
  )
}
