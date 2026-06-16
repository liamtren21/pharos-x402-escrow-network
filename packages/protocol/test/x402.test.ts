import { describe, expect, it } from "vitest";

import {
  hashX402Challenge,
  verifyX402Challenge,
  x402ChallengeSchema,
  type X402Challenge,
} from "../src/index.js";

const challenge: X402Challenge = {
  schema: "pharos.x402.challenge.v1",
  chainId: 688689,
  resource: "/v1/jobs/create",
  termsHash: `0x${"11".repeat(32)}`,
  expiresAt: 2_000_000_000,
  nonce: `0x${"22".repeat(32)}`,
};

describe("x402 challenge protocol", () => {
  it("hashes canonically and verifies before expiry", () => {
    const hash = hashX402Challenge(challenge);
    expect(hashX402Challenge({ ...challenge })).toBe(hash);
    expect(verifyX402Challenge(challenge, hash, challenge.expiresAt - 1)).toBe(true);
    expect(verifyX402Challenge(challenge, hash, challenge.expiresAt)).toBe(false);
  });

  it.each(["chainId", "resource", "termsHash", "expiresAt", "nonce"] as const)(
    "binds %s into the challenge hash",
    (field) => {
      const mutation = {
        chainId: 1,
        resource: "/v1/other",
        termsHash: `0x${"33".repeat(32)}` as const,
        expiresAt: challenge.expiresAt + 1,
        nonce: `0x${"44".repeat(32)}` as const,
      }[field];
      expect(hashX402Challenge({ ...challenge, [field]: mutation })).not.toBe(
        hashX402Challenge(challenge),
      );
    },
  );

  it("rejects malformed or unbound challenges", () => {
    expect(() => x402ChallengeSchema.parse({ ...challenge, extra: true })).toThrow();
    expect(() => x402ChallengeSchema.parse({ ...challenge, chainId: 0 })).toThrow();
  });
});
