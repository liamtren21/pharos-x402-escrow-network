import {
  hashX402Challenge,
  verifyX402Challenge,
  x402ChallengeSchema,
  type X402Challenge,
} from "@pharos-escrow/protocol";

export interface StoredChallenge {
  challenge: X402Challenge;
  challengeHash: `0x${string}`;
  consumed: boolean;
}

export interface ChallengeStore {
  create(value: StoredChallenge): Promise<void>;
  get(nonce: `0x${string}`): Promise<StoredChallenge | undefined>;
  consume(nonce: `0x${string}`): Promise<boolean>;
}

const nonce = (): `0x${string}` => {
  const value = crypto.getRandomValues(new Uint8Array(32));
  return `0x${[...value].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
};

export async function issueChallenge(
  store: ChallengeStore,
  chainId: number,
  resource: string,
  termsHash: `0x${string}`,
  nowSeconds: number,
): Promise<StoredChallenge> {
  const challenge = x402ChallengeSchema.parse({
    schema: "pharos.x402.challenge.v1",
    chainId,
    resource,
    termsHash,
    expiresAt: nowSeconds + 300,
    nonce: nonce(),
  });
  const stored = {
    challenge,
    challengeHash: hashX402Challenge(challenge),
    consumed: false,
  };
  await store.create(stored);
  return stored;
}

export async function authorizeChallenge(
  store: ChallengeStore,
  challenge: X402Challenge,
  challengeHash: `0x${string}`,
  resource: string,
  nowSeconds: number,
): Promise<boolean> {
  const stored = await store.get(challenge.nonce);
  if (
    !stored ||
    stored.consumed ||
    stored.challengeHash !== challengeHash ||
    stored.challenge.resource !== resource ||
    !verifyX402Challenge(challenge, challengeHash, nowSeconds)
  ) {
    return false;
  }
  return store.consume(challenge.nonce);
}
