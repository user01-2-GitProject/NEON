const encoder = new TextEncoder();
export function available() {
  return (process.env.LIVE_KEY_SECRET?.length ?? 0) >= 32;
}
async function key() {
  if (!available()) throw Error("LIVE key storage unavailable");
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(process.env.LIVE_KEY_SECRET!));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export async function seal(service: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(service) },
    await key(),
    encoder.encode(secret),
  );
  return encode(iv) + "." + encode(new Uint8Array(encrypted));
}
export async function open(service: string, value: string) {
  const [nonce, data] = value.split(".");
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(nonce), additionalData: encoder.encode(service) },
      await key(),
      decode(data),
    ),
  );
}
