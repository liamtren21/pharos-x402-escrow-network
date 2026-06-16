import { encodeAbiParameters, keccak256, parseAbiParameters } from "viem";

import { x402ChallengeSchema } from "./schemas.js";
import type { X402Challenge } from "./types.js";

const challengeParameters = parseAbiParameters(
  "string schema, uint256 chainId, string resource, bytes32 termsHash, uint64 expiresAt, bytes32 nonce",
);

export function hashX402Challenge(value: X402Challenge): `0x${string}` {
  const challenge = x402ChallengeSchema.parse(value);
  return keccak256(
    encodeAbiParameters(challengeParameters, [
      challenge.schema,
      BigInt(challenge.chainId),
      challenge.resource,
      challenge.termsHash,
      BigInt(challenge.expiresAt),
      challenge.nonce,
    ]),
  );
}

export function verifyX402Challenge(
  value: X402Challenge,
  expectedHash: `0x${string}`,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const challenge = x402ChallengeSchema.parse(value);
  return challenge.expiresAt > nowSeconds && hashX402Challenge(challenge) === expectedHash;
}
