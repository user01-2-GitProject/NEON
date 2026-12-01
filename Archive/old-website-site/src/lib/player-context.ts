/* The player's shared state, in its own module so Player.tsx only
   exports components (React fast refresh). */
import { createContext, useContext } from 'react'
import type { Track } from './player'

export type PlayerApi = {
  track: Track | null
  playing: boolean
  loading: boolean
  /* Start this track, or toggle it if it is already loaded. */
  playTrack: (track: Track) => void
}

export const PlayerContext = createContext<PlayerApi | null>(null)

export function usePlayer(): PlayerApi {
  const api = useContext(PlayerContext)
  if (!api) throw new Error('usePlayer outside PlayerProvider')
  return api
}
