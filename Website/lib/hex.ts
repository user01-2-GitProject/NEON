// Lowercase hex for raw bytes — token bodies, token hashes, account ids.
// One copy so every caller pads and cases bytes the same way.
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
