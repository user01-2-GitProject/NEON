/* In-site video player (item 65): a privacy-enhanced YouTube embed
   for a show's playlist, lazy in two senses — no iframe exists until
   the visitor presses play (the facade is the show's own cover art),
   and the iframe is a youtube-nocookie embed, so no YouTube cookies
   are set before that press.

   Playback coordination: the player talks to the YouTube IFrame API
   over postMessage (no iframe_api script to load — enablejsapi=1 in
   the embed URL is enough). State changes from the player report back
   into the shared PlaybackProvider, so starting the video pauses any
   audio and the bottom bar's pause/resume buttons drive this player.
   The facade click notifies play immediately (that press is the user
   asking to watch); the state-change listener then corrects the bar
   if the browser blocks autoplay and the player stays paused.

   No sandbox attribute: sandboxing breaks YouTube's playback
   controls, so the controls are the nocookie domain plus the
   frame-src CSP in vercel.json (tunein.com + youtube-nocookie.com).
   The iframe carries loading="lazy" and a strict referrer policy. */

import { useCallback, useEffect, useRef, useState } from 'react'
import { youtubeNocookieEmbedUrl, YOUTUBE_NOCOOKIE_ORIGIN } from '../lib/video'
import { usePlayback, type VideoController } from '../lib/playback-context'

type YouTubeStateMessage = {
  event?: string
  info?: number
  id?: string
}

const YT_STATE_ENDED = 0
const YT_STATE_PLAYING = 1
const YT_STATE_PAUSED = 2

export function VideoPlayer({
  playlistId,
  playlistUrl,
  title,
  showName,
  poster,
}: {
  playlistId: string
  playlistUrl: string
  title: string
  showName: string
  poster: string | null
}) {
  const playback = usePlayback()
  const [started, setStarted] = useState(false)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const playerId = `neon-video-${playlistId}`
  const controllerRef = useRef<VideoController | null>(null)
  const playbackRef = useRef(playback)

  // Latest-ref pattern: the message listener below is subscribed once
  // per player, but must always see the current playback api.
  useEffect(() => {
    playbackRef.current = playback
  })

  // Built lazily on first use (event handlers and effects only — never
  // during render). Reads the iframe at call time, so it stays valid
  // after the iframe mounts.
  const getController = useCallback((): VideoController => {
    if (!controllerRef.current) {
      const postCommand = (func: 'playVideo' | 'pauseVideo') => {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func, args: [], id: playerId }),
          YOUTUBE_NOCOOKIE_ORIGIN,
        )
      }
      controllerRef.current = {
        pause: () => postCommand('pauseVideo'),
        play: () => postCommand('playVideo'),
      }
    }
    return controllerRef.current
  }, [playerId])

  const start = () => {
    if (started) return
    setStarted(true)
    // The visitor asked to watch: pause any audio now, and put the
    // video on the bar. The state-change listener below corrects the
    // bar if autoplay is blocked and the player stays paused.
    playbackRef.current.notifyVideoPlay({ title, show: showName }, getController())
  }

  useEffect(() => {
    if (!started) return
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== YOUTUBE_NOCOOKIE_ORIGIN) return
      let data: YouTubeStateMessage
      try {
        data = typeof event.data === 'string' ? (JSON.parse(event.data) as YouTubeStateMessage) : event.data
      } catch {
        return
      }
      if (data.id !== playerId || data.event !== 'onStateChange' || typeof data.info !== 'number') return
      const api = playbackRef.current
      if (data.info === YT_STATE_PLAYING) {
        api.notifyVideoPlay({ title, show: showName }, getController())
      } else if (data.info === YT_STATE_PAUSED) {
        api.notifyVideoPause()
      } else if (data.info === YT_STATE_ENDED) {
        api.notifyVideoEnded()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [started, playerId, title, showName, getController])

  const onIframeLoad = () => {
    // Subscribe to the player's state changes (the IFrame API's
    // 'listening' handshake — no iframe_api script needed).
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'listening', id: playerId }),
      YOUTUBE_NOCOOKIE_ORIGIN,
    )
  }

  if (!started) {
    return (
      <div className="video-player">
        <button type="button" className="video-facade" onClick={start} aria-label={`Play ${title}`}>
          {poster ? (
            <img src={poster} alt="" className="video-poster" loading="lazy" />
          ) : (
            <span className="video-poster video-poster--blank" aria-hidden="true" />
          )}
          <span className="video-play" aria-hidden="true">
            ▶
          </span>
          <span className="video-facade-caption">Watch on YouTube</span>
        </button>
      </div>
    )
  }

  return (
    <>
      <div className="video-player">
        <iframe
          ref={iframeRef}
          id={playerId}
          className="video-frame"
          title={title}
          src={`${youtubeNocookieEmbedUrl(playlistId)}&autoplay=1`}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          onLoad={onIframeLoad}
        />
      </div>
      <p className="video-source">
        <a href={playlistUrl}>Open this playlist on YouTube →</a>
      </p>
    </>
  )
}
