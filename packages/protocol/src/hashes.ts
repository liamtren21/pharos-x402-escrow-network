import { encodeAbiParameters, keccak256 } from "viem";

import { artifactRefSchema, jobTermsSchema } from "./schemas.js";
import type { ArtifactRef, JobTerms, SettlementReceipt } from "./types.js";

const artifactRefParameters = [
  {
    name: "artifact",
    type: "tuple",
    components: [
      { name: "blobId", type: "string" },
      { name: "contentHash", type: "bytes32" },
      { name: "schema", type: "string" },
      { name: "accessPolicyHash", type: "bytes32" },
    ],
  },
] as const;

const jobTermsParameters = [
  {
    name: "terms",
    type: "tuple",
    components: [
      { name: "schema", type: "string" },
      { name: "jobType", type: "string" },
      { name: "verificationMethod", type: "string" },
      { name: "paymentToken", type: "address" },
      { name: "paymentAmount", type: "uint256" },
      { name: "clientBond", type: "uint256" },
      { name: "workerBond", type: "uint256" },
      { name: "workDeadline", type: "uint64" },
      { name: "challengeDeadlineSeconds", type: "uint64" },
      {
        name: "spec",
        type: "tuple",
        components: artifactRefParameters[0].components,
      },
    ],
  },
] as const;

const settlementReceiptParameters = [
  {
    name: "receipt",
    type: "tuple",
    components: [
      { name: "jobId", type: "bytes32" },
      { name: "terminalState", type: "uint8" },
      { name: "paymentAmount", type: "uint256" },
      { name: "treasuryFee", type: "uint256" },
      { name: "clientBond", type: "uint256" },
      { name: "workerBond", type: "uint256" },
      { name: "resultHash", type: "bytes32" },
      { name: "evidenceHash", type: "bytes32" },
      { name: "timestamp", type: "uint64" },
      { name: "disputeClaimHash", type: "bytes32" },
      { name: "disputeEvidenceHash", type: "bytes32" },
      { name: "rulingHash", type: "bytes32" },
      { name: "settlementHash", type: "bytes32" },
    ],
  },
] as const;

export function hashArtifactRef(artifact: ArtifactRef): `0x${string}` {
  const validated = artifactRefSchema.parse(artifact);
  return keccak256(encodeAbiParameters(artifactRefParameters, [validated]));
}

export function hashJobTerms(terms: JobTerms): `0x${string}` {
  const validated = jobTermsSchema.parse(terms);
  return keccak256(
    encodeAbiParameters(jobTermsParameters, [
      {
        ...validated,
        workDeadline: BigInt(validated.workDeadline),
        challengeDeadlineSeconds: BigInt(validated.challengeDeadlineSeconds),
      },
    ]),
  );
}

export function hashSettlementReceipt(receipt: SettlementReceipt): `0x${string}` {
  return keccak256(
    encodeAbiParameters(settlementReceiptParameters, [
      { ...receipt, timestamp: BigInt(receipt.timestamp) },
    ]),
  );
}
