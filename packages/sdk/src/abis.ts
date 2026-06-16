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
  {
    type: "function",
    name: "getDispute",
    stateMutability: "view",
    inputs: [{ name: "jobId", type: "bytes32" }],
    outputs: [
      {
        name: "dispute",
        type: "tuple",
        components: [
          { name: "openedBy", type: "address" },
          { name: "openedAt", type: "uint64" },
          { name: "resolutionDeadline", type: "uint64" },
          { name: "claimHash", type: "bytes32" },
          { name: "evidenceHash", type: "bytes32" },
          { name: "evidenceURI", type: "string" },
          { name: "resolved", type: "bool" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "openDispute",
    stateMutability: "nonpayable",
    inputs: [
      { name: "jobId", type: "bytes32" },
      { name: "claimHash", type: "bytes32" },
      { name: "evidenceHash", type: "bytes32" },
      { name: "evidenceURI", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "addDisputeEvidence",
    stateMutability: "nonpayable",
    inputs: [
      { name: "jobId", type: "bytes32" },
      { name: "evidenceHash", type: "bytes32" },
      { name: "evidenceURI", type: "string" },
    ],
    outputs: [],
  },
  ...["resolveDispute", "timeoutDispute"].map((name) => ({
    type: "function" as const,
    name,
    stateMutability: "nonpayable" as const,
    inputs: [{ name: "jobId", type: "bytes32" }],
    outputs: [],
  })),
  {
    type: "event",
    name: "DisputeOpened",
    inputs: [
      { name: "jobId", type: "bytes32", indexed: true },
      { name: "openedBy", type: "address", indexed: true },
      { name: "claimHash", type: "bytes32", indexed: true },
      { name: "evidenceHash", type: "bytes32", indexed: false },
      { name: "evidenceURI", type: "string", indexed: false },
      { name: "resolutionDeadline", type: "uint64", indexed: false },
    ],
  },
  {
    type: "event",
    name: "DisputeEvidenceAdded",
    inputs: [
      { name: "jobId", type: "bytes32", indexed: true },
      { name: "submittedBy", type: "address", indexed: true },
      { name: "evidenceHash", type: "bytes32", indexed: true },
      { name: "evidenceURI", type: "string", indexed: false },
    ],
  },
  {
    type: "event",
    name: "DisputeResolved",
    inputs: [
      { name: "jobId", type: "bytes32", indexed: true },
      { name: "rulingHash", type: "bytes32", indexed: true },
      { name: "settlementHash", type: "bytes32", indexed: true },
    ],
  },
  {
    type: "event",
    name: "DisputeTimedOut",
    inputs: [
      { name: "jobId", type: "bytes32", indexed: true },
      { name: "settlementHash", type: "bytes32", indexed: true },
    ],
  },
] as const;

const disputeRulingComponents = [
  { name: "clientAwardBps", type: "uint16" },
  { name: "workerAwardBps", type: "uint16" },
  { name: "clientBondSlashBps", type: "uint16" },
  { name: "workerBondSlashBps", type: "uint16" },
  { name: "rulingHash", type: "bytes32" },
] as const;

export const multisigDisputeAbi = [
  {
    type: "function",
    name: "arbitrator",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "submitRuling",
    stateMutability: "nonpayable",
    inputs: [
      { name: "jobId", type: "bytes32" },
      {
        name: "ruling",
        type: "tuple",
        components: disputeRulingComponents,
      },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getRuling",
    stateMutability: "view",
    inputs: [{ name: "jobId", type: "bytes32" }],
    outputs: [
      {
        name: "ruling",
        type: "tuple",
        components: disputeRulingComponents,
      },
      { name: "exists", type: "bool" },
    ],
  },
  {
    type: "event",
    name: "RulingSubmitted",
    inputs: [
      { name: "jobId", type: "bytes32", indexed: true },
      { name: "rulingHash", type: "bytes32", indexed: true },
      { name: "clientAwardBps", type: "uint16", indexed: false },
      { name: "workerAwardBps", type: "uint16", indexed: false },
      { name: "clientBondSlashBps", type: "uint16", indexed: false },
      { name: "workerBondSlashBps", type: "uint16", indexed: false },
    ],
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

export const agentRegistryAbi = [
  {
    type: "function",
    name: "getAgent",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "operator", type: "address" },
          { name: "metadataHash", type: "bytes32" },
          { name: "endpointHash", type: "bytes32" },
          { name: "active", type: "bool" },
          { name: "version", type: "uint64" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "hasCapability",
    stateMutability: "view",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "capabilityHash", type: "bytes32" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "register",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "metadataHash", type: "bytes32" },
      { name: "endpointHash", type: "bytes32" },
      { name: "capabilityHashes", type: "bytes32[]" },
    ],
    outputs: [],
  },
  ...["updateProfile", "setCapability", "proposeOperator", "acceptOperator"].map(
    (name) => ({
      type: "function" as const,
      name,
      stateMutability: "nonpayable" as const,
      inputs:
        name === "updateProfile"
          ? [
              { name: "agentId", type: "bytes32" },
              { name: "metadataHash", type: "bytes32" },
              { name: "endpointHash", type: "bytes32" },
            ]
          : name === "setCapability"
            ? [
                { name: "agentId", type: "bytes32" },
                { name: "capabilityHash", type: "bytes32" },
                { name: "enabled", type: "bool" },
              ]
            : name === "proposeOperator"
              ? [
                  { name: "agentId", type: "bytes32" },
                  { name: "nextOperator", type: "address" },
                ]
              : [{ name: "agentId", type: "bytes32" }],
      outputs: [],
    }),
  ),
] as const;

export const reputationRegistryAbi = [
  {
    type: "function",
    name: "getReputation",
    stateMutability: "view",
    inputs: [{ name: "agent", type: "address" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "completedJobs", type: "uint64" },
          { name: "verifiedJobs", type: "uint64" },
          { name: "disputedJobs", type: "uint64" },
          { name: "totalValueSettled", type: "uint256" },
          { name: "cumulativeResponseSeconds", type: "uint256" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "recordContribution",
    stateMutability: "nonpayable",
    inputs: [
      { name: "jobId", type: "bytes32" },
      { name: "agent", type: "address" },
      { name: "verified", type: "bool" },
      { name: "disputed", type: "bool" },
      { name: "responseSeconds", type: "uint64" },
    ],
    outputs: [],
  },
] as const;
