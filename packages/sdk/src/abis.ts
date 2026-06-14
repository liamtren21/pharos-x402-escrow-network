export const managerAbi = [
  {
    type: "function",
    name: "createJobNonce",
    stateMutability: "view",
    inputs: [{ name: "client", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "assignmentAccepted",
    stateMutability: "view",
    inputs: [{ name: "jobId", type: "bytes32" }],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "createJob",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "canonicalTerms",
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
            components: [
              { name: "blobId", type: "string" },
              { name: "contentHash", type: "bytes32" },
              { name: "schema", type: "string" },
              { name: "accessPolicyHash", type: "bytes32" },
            ],
          },
        ],
      },
      { name: "client", type: "address" },
      { name: "nonce", type: "uint256" },
      { name: "deadline", type: "uint64" },
      { name: "signature", type: "bytes" },
    ],
    outputs: [{ name: "jobId", type: "bytes32" }],
  },
  ...[
    "openJob",
    "fundJob",
    "acceptAssignment",
    "startWork",
    "verifyResult",
    "acceptResult",
    "settleAfterChallengeWindow",
  ].map((name) => ({
    type: "function" as const,
    name,
    stateMutability: "nonpayable" as const,
    inputs: [{ name: "jobId", type: "bytes32" }],
    outputs: name === "verifyResult" ? [{ type: "bool" }] : [],
  })),
  {
    type: "function",
    name: "assignDirect",
    stateMutability: "nonpayable",
    inputs: [
      { name: "jobId", type: "bytes32" },
      { name: "worker", type: "address" },
      {
        name: "modules",
        type: "tuple",
        components: [
          { name: "assignment", type: "address" },
          { name: "payment", type: "address" },
          { name: "verifier", type: "address" },
          { name: "dispute", type: "address" },
          { name: "bond", type: "address" },
          { name: "fee", type: "address" },
        ],
      },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "submitResult",
    stateMutability: "nonpayable",
    inputs: [
      { name: "jobId", type: "bytes32" },
      { name: "resultHash", type: "bytes32" },
      { name: "proof", type: "bytes" },
    ],
    outputs: [],
  },
] as const;

export const registryAbi = [
  {
    type: "event",
    name: "JobCreated",
    inputs: [
      { name: "jobId", type: "bytes32", indexed: true },
      { name: "client", type: "address", indexed: true },
      { name: "termsHash", type: "bytes32", indexed: true },
    ],
  },
  {
    type: "function",
    name: "getJob",
    stateMutability: "view",
    inputs: [{ name: "jobId", type: "bytes32" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "client", type: "address" },
          { name: "worker", type: "address" },
          { name: "state", type: "uint8" },
          {
            name: "terms",
            type: "tuple",
            components: [
              { name: "termsHash", type: "bytes32" },
              { name: "jobTypeHash", type: "bytes32" },
              { name: "verificationMethodHash", type: "bytes32" },
              { name: "paymentToken", type: "address" },
              { name: "paymentAmount", type: "uint256" },
              { name: "clientBond", type: "uint256" },
              { name: "workerBond", type: "uint256" },
              { name: "workDeadline", type: "uint64" },
              { name: "challengeDeadlineSeconds", type: "uint64" },
              { name: "specHash", type: "bytes32" },
            ],
          },
          {
            name: "modules",
            type: "tuple",
            components: [
              { name: "assignment", type: "address" },
              { name: "payment", type: "address" },
              { name: "verifier", type: "address" },
              { name: "dispute", type: "address" },
              { name: "bond", type: "address" },
              { name: "fee", type: "address" },
            ],
          },
          { name: "modulesFrozen", type: "bool" },
        ],
      },
    ],
  },
] as const;

export const receiptAbi = [
  {
    type: "function",
    name: "getReceipt",
    stateMutability: "view",
    inputs: [{ name: "jobId", type: "bytes32" }],
    outputs: [
      {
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
    ],
  },
  {
    type: "function",
    name: "receiptHash",
    stateMutability: "view",
    inputs: [{ name: "jobId", type: "bytes32" }],
    outputs: [{ type: "bytes32" }],
  },
] as const;
