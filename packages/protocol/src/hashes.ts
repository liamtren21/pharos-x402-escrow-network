import { encodeAbiParameters, keccak256 } from "viem";

import { artifactRefSchema, jobTermsSchema } from "./schemas.js";
import type { ArtifactRef, JobTerms } from "./types.js";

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
