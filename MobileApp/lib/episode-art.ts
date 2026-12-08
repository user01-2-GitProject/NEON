// Episode art rules shared by the picker and tests. Pure TypeScript.

/** Square size we upload: Apple wants 1400 to 3000 px; 1400 keeps it small. */
export const ART_PX = 1400;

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
