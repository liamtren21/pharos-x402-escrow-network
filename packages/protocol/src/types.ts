export const jobTypes = [
  "digital.audit.v1",
  "onchain.execution.v1",
] as const;

export const verificationMethods = [
  "content.audit.v1",
  "evm.transaction.v1",
] as const;

export interface ArtifactRef {
  blobId: string;
  contentHash: `0x${string}`;
  schema: string;
  accessPolicyHash: `0x${string}`;
}

export interface JobTerms {
  schema: "pharos.escrow.job.v1";
  jobType: (typeof jobTypes)[number];
  verificationMethod: (typeof verificationMethods)[number];
  paymentToken: `0x${string}`;
  paymentAmount: bigint;
  clientBond: bigint;
  workerBond: bigint;
  workDeadline: number;
  challengeDeadlineSeconds: number;
  spec: ArtifactRef;
}

export interface SettlementReceipt {
  jobId: `0x${string}`;
  terminalState: number;
  paymentAmount: bigint;
  treasuryFee: bigint;
  clientBond: bigint;
  workerBond: bigint;
  resultHash: `0x${string}`;
  evidenceHash: `0x${string}`;
  timestamp: number;
  disputeClaimHash: `0x${string}`;
  disputeEvidenceHash: `0x${string}`;
  rulingHash: `0x${string}`;
  settlementHash: `0x${string}`;
}

export interface X402Challenge {
  schema: "pharos.x402.challenge.v1";
  chainId: number;
  resource: string;
  termsHash: `0x${string}`;
  expiresAt: number;
  nonce: `0x${string}`;
}
