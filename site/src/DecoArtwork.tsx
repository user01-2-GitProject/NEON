import { useState } from 'react'
import decoArt from './assets/deco/broadcast-palace.png'

export function DecoArtwork({ src, alt, className, onError }: {
  src?: string
  alt: string
  className: string
  onError?: () => void
}) {
  const [failed, setFailed] = useState(!src)

  if (!failed) {
    return (
      <img
        src={src}
        alt={alt}
        className={className}
        loading="lazy"
        onError={() => {
          onError?.()
          setFailed(true)
        }}
      />
    )
  }

  return (
    <div className={`deco-art ${className}`} role="img" aria-label={`${alt} placeholder`}>
      <img src={decoArt} alt="" aria-hidden="true" />
      <span className="deco-art-pulse" aria-hidden="true" />
    </div>
  )
}
