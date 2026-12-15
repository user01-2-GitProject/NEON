// Episode art rules shared by the picker and tests. Pure TypeScript.

/** Square size we upload: Apple prefers 3000 × 3000 (it allows 1400 to 3000). */
export const ART_PX = 3000;

/** The website refuses pictures over 4 MB; stay a little under it. */
export const ART_MAX_BYTES = 3.5 * 1024 * 1024;

/** JPEG qualities to try, best first, until the picture fits ART_MAX_BYTES. */
export const ART_QUALITIES = [0.85, 0.7, 0.55];

/** Bytes in a file from the length of its base64 text. */
export function base64Bytes(b64: string): number {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

/** The centred square inside a width × height picture. */
export function squareCrop(width: number, height: number) {
  const side = Math.min(width, height);
  return {
    originX: Math.floor((width - side) / 2),
    originY: Math.floor((height - side) / 2),
    width: side,
    height: side,
  };
}
