import { hashTypedData } from "viem";

export interface CreateJobIntent {
  client: `0x${string}`;
  termsHash: `0x${string}`;
  nonce: bigint;
  deadline: bigint;
}

export interface SubmitResultIntent {
  worker: `0x${string}`;
  jobId: `0x${string}`;
  resultHash: `0x${string}`;
  artifactHash: `0x${string}`;
  nonce: bigint;
  deadline: bigint;
}

export const createJobIntentTypes = {
  CreateJobIntent: [
    { name: "client", type: "address" },
    { name: "termsHash", type: "bytes32" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint64" },
  ],
} as const;

export const submitResultIntentTypes = {
  SubmitResultIntent: [
    { name: "worker", type: "address" },
    { name: "jobId", type: "bytes32" },
    { name: "resultHash", type: "bytes32" },
    { name: "artifactHash", type: "bytes32" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint64" },
  ],
} as const;

const domainName = "Pharos x402 Escrow Network";
const domainVersion = "1";

export function hashCreateJobIntent(
  intent: CreateJobIntent,
  chainId: number,
  verifyingContract: `0x${string}`,
): `0x${string}` {
  return hashTypedData({
    domain: {
      name: domainName,
      version: domainVersion,
      chainId,
      verifyingContract,
    },
    types: createJobIntentTypes,
    primaryType: "CreateJobIntent",
    message: intent,
  });
}

export function hashSubmitResultIntent(
  intent: SubmitResultIntent,
  chainId: number,
  verifyingContract: `0x${string}`,
): `0x${string}` {
  return hashTypedData({
    domain: {
      name: domainName,
      version: domainVersion,
      chainId,
      verifyingContract,
    },
    types: submitResultIntentTypes,
    primaryType: "SubmitResultIntent",
    message: intent,
  });
}
