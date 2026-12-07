import { describe, it, expect } from "vitest";
import sodium from "libsodium-wrappers";
import { sealedBox, toBase64, fromBase64 } from "../src/sealedbox";

describe("sealedBox", () => {
  it("opens with libsodium crypto_box_seal_open (what GitHub uses)", async () => {
    await sodium.ready;
    const kp = sodium.crypto_box_keypair();
    for (const msg of ["sk-ant-test-123", "", "ünïcødé ✓", "x".repeat(5000)]) {
      const sealed = sealedBox(new TextEncoder().encode(msg), kp.publicKey);
      const opened = sodium.crypto_box_seal_open(sealed, kp.publicKey, kp.privateKey);
      expect(new TextDecoder().decode(opened)).toBe(msg);
    }
  });

  it("is randomised per call", async () => {
    await sodium.ready;
    const kp = sodium.crypto_box_keypair();
    const m = new TextEncoder().encode("same");
    expect(toBase64(sealedBox(m, kp.publicKey))).not.toBe(toBase64(sealedBox(m, kp.publicKey)));
  });

  it("round-trips base64", () => {
    const b = new Uint8Array([0, 1, 254, 255, 128]);
    expect(fromBase64(toBase64(b))).toEqual(b);
  });
});
