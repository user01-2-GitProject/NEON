/* Playback context (item 65): the types and the hook for the shared
   playback coordination. Kept in its own file (no components) so the
   fast-refresh rule stays quiet — see ./playback for the provider, the
   tracked audio element, and the bottom bar. */

import { createContext, useContext } from 'react'

export type PlaybackKind = 'audio' | 'video'

export type NowPlaying = {
  kind: PlaybackKind
  title: string
  show: string
  paused: boolean
}

export type VideoController = {
  pause: () => void
  play: () => void
}

export type PlaybackApi = {
  nowPlaying: NowPlaying | null
  registerAudio: (el: HTMLAudioElement) => void
  unregisterAudio: (el: HTMLAudioElement) => void
  notifyAudioPlay: (meta: { title: string; show: string }, el: HTMLAudioElement) => void
  notifyAudioPause: (el: HTMLAudioElement) => void
  notifyAudioEnded: (el: HTMLAudioElement) => void
  notifyVideoPlay: (meta: { title: string; show: string }, controller: VideoController) => void
  notifyVideoPause: () => void
  notifyVideoEnded: () => void
  pauseCurrent: () => void
  resumeCurrent: () => void
  clearCurrent: () => void
}

export const PlaybackContext = createContext<PlaybackApi | null>(null)

export function usePlayback(): PlaybackApi {
  const api = useContext(PlaybackContext)
  if (!api) throw new Error('usePlayback must be used inside PlaybackProvider')
  return api
}
