/* Shared playback coordination (item 65): the site has two kinds of
   media — the native <audio> episode players on current main, and the
   YouTube video player — and they must never overlap. One provider owns
   the "what is playing now" state. Audio elements register with it and
   report play/pause/ended; the video player reports the same. Starting
   one pauses the other, and the shared bottom bar shows whichever is
   playing with one pause/resume button.

   Overlap note for PR #45 (neon/audio-player, open, conflicted): that
   PR replaces the native <audio> elements with one shared <audio>
   element owned by its PlayerProvider. When it lands, the audio side
   of this coordinator moves onto that shared element — register its
   'play'/'pause'/'ended' events the same way TrackedAudio does here,
   and drop TrackedAudio. The video side and the bar need no change.
   Until then this works with the audio player as it exists on main. */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { recordEvent } from '../telemetry'
import {
  PlaybackContext,
  usePlayback,
  type NowPlaying,
  type PlaybackApi,
  type VideoController,
} from './playback-context'

export function PlaybackProvider({ children }: { children: ReactNode }) {
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null)
  const nowPlayingRef = useRef<NowPlaying | null>(null)
  const audioElsRef = useRef(new Set<HTMLAudioElement>())
  const currentAudioRef = useRef<HTMLAudioElement | null>(null)
  const videoControllerRef = useRef<VideoController | null>(null)

  const setCurrent = useCallback((next: NowPlaying | null) => {
    nowPlayingRef.current = next
    setNowPlaying(next)
  }, [])

  const registerAudio = useCallback((el: HTMLAudioElement) => {
    audioElsRef.current.add(el)
  }, [])

  const unregisterAudio = useCallback((el: HTMLAudioElement) => {
    audioElsRef.current.delete(el)
    if (currentAudioRef.current === el) currentAudioRef.current = null
  }, [])

  const pauseAllAudioExcept = useCallback((except: HTMLAudioElement | null) => {
    for (const el of audioElsRef.current) {
      if (el !== except && !el.paused) el.pause()
    }
  }, [])

  const notifyAudioPlay = useCallback(
    (meta: { title: string; show: string }, el: HTMLAudioElement) => {
      // One audio track at a time, and never under a video.
      pauseAllAudioExcept(el)
      videoControllerRef.current?.pause()
      currentAudioRef.current = el
      setCurrent({ kind: 'audio', title: meta.title, show: meta.show, paused: false })
      recordEvent('audio_play', { show: meta.show })
    },
    [pauseAllAudioExcept, setCurrent],
  )

  const notifyAudioPause = useCallback(
    (el: HTMLAudioElement) => {
      // Only the current track's pause marks the bar paused: when a
      // video starts, the other tracks' pauses must not touch the bar.
      if (nowPlayingRef.current?.kind === 'audio' && currentAudioRef.current === el) {
        setCurrent({ ...nowPlayingRef.current, paused: true })
      }
    },
    [setCurrent],
  )

  const notifyAudioEnded = useCallback(
    (el: HTMLAudioElement) => {
      if (nowPlayingRef.current?.kind === 'audio' && currentAudioRef.current === el) {
        currentAudioRef.current = null
        setCurrent(null)
      }
    },
    [setCurrent],
  )

  const notifyVideoPlay = useCallback(
    (meta: { title: string; show: string }, controller: VideoController) => {
      pauseAllAudioExcept(null)
      videoControllerRef.current = controller
      setCurrent({ kind: 'video', title: meta.title, show: meta.show, paused: false })
      recordEvent('video_play', { show: meta.show })
    },
    [pauseAllAudioExcept, setCurrent],
  )

  const notifyVideoPause = useCallback(() => {
    if (nowPlayingRef.current?.kind === 'video') {
      setCurrent({ ...nowPlayingRef.current, paused: true })
    }
  }, [setCurrent])

  const notifyVideoEnded = useCallback(() => {
    if (nowPlayingRef.current?.kind === 'video') {
      videoControllerRef.current = null
      setCurrent(null)
    }
  }, [setCurrent])

  const pauseCurrent = useCallback(() => {
    const current = nowPlayingRef.current
    if (!current) return
    if (current.kind === 'audio') {
      currentAudioRef.current?.pause()
    } else {
      videoControllerRef.current?.pause()
    }
  }, [])

  const resumeCurrent = useCallback(() => {
    const current = nowPlayingRef.current
    if (!current) return
    if (current.kind === 'audio') {
      void currentAudioRef.current?.play()
    } else {
      videoControllerRef.current?.play()
    }
  }, [])

  const clearCurrent = useCallback(() => {
    pauseAllAudioExcept(null)
    videoControllerRef.current?.pause()
    videoControllerRef.current = null
    currentAudioRef.current = null
    setCurrent(null)
  }, [pauseAllAudioExcept, setCurrent])

  const api = useMemo<PlaybackApi>(
    () => ({
      nowPlaying,
      registerAudio,
      unregisterAudio,
      notifyAudioPlay,
      notifyAudioPause,
      notifyAudioEnded,
      notifyVideoPlay,
      notifyVideoPause,
      notifyVideoEnded,
      pauseCurrent,
      resumeCurrent,
      clearCurrent,
    }),
    [
      nowPlaying,
      registerAudio,
      unregisterAudio,
      notifyAudioPlay,
      notifyAudioPause,
      notifyAudioEnded,
      notifyVideoPlay,
      notifyVideoPause,
      notifyVideoEnded,
      pauseCurrent,
      resumeCurrent,
      clearCurrent,
    ],
  )

  return <PlaybackContext.Provider value={api}>{children}</PlaybackContext.Provider>
}

/* An episode <audio> element wired into the shared coordination. It
   renders exactly the native controls main already had — the only
   difference is the play/pause/ended reports, so starting it pauses
   any video (and any other audio) and the bottom bar picks it up. */
export function TrackedAudio({
  src,
  title,
  show,
  className,
}: {
  src: string
  title: string
  show: string
  className?: string
}) {
  const playback = usePlayback()
  const ref = useRef<HTMLAudioElement | null>(null)
  const { registerAudio, unregisterAudio } = playback

  useEffect(() => {
    const el = ref.current
    if (!el) return
    registerAudio(el)
    return () => unregisterAudio(el)
  }, [registerAudio, unregisterAudio])

  return (
    <audio
      ref={ref}
      controls
      preload="none"
      src={src}
      className={className}
      onPlay={() => {
        if (ref.current) playback.notifyAudioPlay({ title, show }, ref.current)
      }}
      onPause={() => {
        if (ref.current) playback.notifyAudioPause(ref.current)
      }}
      onEnded={() => {
        if (ref.current) playback.notifyAudioEnded(ref.current)
      }}
    />
  )
}

/* The shared bottom bar: one bar for both media kinds, showing what is
   playing (or paused) with a single pause/resume button and a close
   button. It is fixed to the viewport bottom and renders a spacer in
   the page flow so it never covers the footer. Hidden when nothing
   has played yet. */
export function NowPlayingBar() {
  const { nowPlaying, pauseCurrent, resumeCurrent, clearCurrent } = usePlayback()
  if (!nowPlaying) return null
  const label = nowPlaying.kind === 'video' ? 'Watching' : 'Listening'
  return (
    <>
      <div className="now-playing-spacer" aria-hidden="true" />
      <div className="now-playing-bar" role="region" aria-label="Now playing">
        <div className="container now-playing-inner">
          <button
            type="button"
            className="now-playing-toggle"
            onClick={() => (nowPlaying.paused ? resumeCurrent() : pauseCurrent())}
            aria-label={nowPlaying.paused ? `Resume ${nowPlaying.title}` : `Pause ${nowPlaying.title}`}
          >
            {nowPlaying.paused ? '▶' : '❚❚'}
          </button>
          <div className="now-playing-track">
            <p className="now-playing-title">
              {label}: {nowPlaying.title}
            </p>
            <p className="now-playing-show">{nowPlaying.show}</p>
          </div>
          <button
            type="button"
            className="now-playing-close"
            onClick={clearCurrent}
            aria-label={`Stop ${nowPlaying.title}`}
          >
            ✕
          </button>
        </div>
      </div>
    </>
  )
}
