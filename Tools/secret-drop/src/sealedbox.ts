// libsodium crypto_box_seal, which GitHub requires for Actions secrets.
// Ephemeral X25519 key pair, nonce = BLAKE2b-192(ephemeralPk || recipientPk),
// output = ephemeralPk || crypto_box(message). Pure JS, so it runs on Workers.
import nacl from "tweetnacl";
import { blake2b } from "blakejs";

export function sealedBox(message: Uint8Array, recipientPk: Uint8Array): Uint8Array {
  if (recipientPk.length !== nacl.box.publicKeyLength) throw new Error("bad public key");
  const eph = nacl.box.keyPair();
  const nonceInput = new Uint8Array(64);
  nonceInput.set(eph.publicKey, 0);
  nonceInput.set(recipientPk, 32);
  const nonce = blake2b(nonceInput, undefined, nacl.box.nonceLength);
  const boxed = nacl.box(message, nonce, recipientPk, eph.secretKey);
  eph.secretKey.fill(0);
  const out = new Uint8Array(32 + boxed.length);
  out.set(eph.publicKey, 0);
  out.set(boxed, 32);
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
