import { describe, expect, it } from "vitest";

import {
  hashArtifactRef,
  hashJobTerms,
  hashSettlementReceipt,
  jobTermsSchema,
  type JobTerms,
} from "../src/index.js";

const rawTerms = {
  schema: "pharos.escrow.job.v1",
  jobType: "digital.audit.v1",
  verificationMethod: "content.audit.v1",
  paymentToken: "0x1111111111111111111111111111111111111111",
  paymentAmount: "250000000",
  clientBond: "25000000",
  workerBond: "50000000",
  workDeadline: 1_800_000_000,
  challengeDeadlineSeconds: 86_400,
  spec: {
    blobId: "ipfs://bafybeigdigitalaudit",
    contentHash:
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    schema: "pharos.audit.spec.v1",
    accessPolicyHash:
      "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  },
} as const;

describe("hashArtifactRef", () => {
  it("matches the canonical known-answer vector", () => {
    const artifact = jobTermsSchema.parse(rawTerms).spec;
    expect(hashArtifactRef(artifact)).toBe(
      "0x0acb1ab72a1234426d129abec27af9dd84b6c988f1814fc8b2bd3a26f9757cc0",
    );
  });

  it("is deterministic and sensitive to every artifact field", () => {
    const artifact = jobTermsSchema.parse(rawTerms).spec;
    const hash = hashArtifactRef(artifact);

    expect(hashArtifactRef(artifact)).toBe(hash);

    const changes = [
      { blobId: "ipfs://different" },
      {
        contentHash:
          "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
      },
      { schema: "pharos.audit.spec.v2" },
      {
        accessPolicyHash:
          "0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
      },
    ] as const;

    for (const change of changes) {
      expect(hashArtifactRef({ ...artifact, ...change })).not.toBe(hash);
    }
  });
});

describe("hashSettlementReceipt", () => {
  it("matches the Solidity known-answer vector", () => {
    expect(
      hashSettlementReceipt({
        jobId: `0x${"11".repeat(32)}`,
        terminalState: 8,
        paymentAmount: 1_000n,
        treasuryFee: 10n,
        clientBond: 50n,
        workerBond: 25n,
        resultHash: `0x${"22".repeat(32)}`,
        evidenceHash: `0x${"33".repeat(32)}`,
        timestamp: 1_700_000_000,
        disputeClaimHash: `0x${"44".repeat(32)}`,
        disputeEvidenceHash: `0x${"55".repeat(32)}`,
        rulingHash: `0x${"66".repeat(32)}`,
        settlementHash: `0x${"77".repeat(32)}`,
      }),
    ).toBe("0x7be40f2c7a68c761ec9852ad03cefbfaf162f9c776b2e751a17aaee0f376d737");
  });
});

describe("hashJobTerms", () => {
  it("matches the canonical known-answer vector", () => {
    expect(hashJobTerms(jobTermsSchema.parse(rawTerms))).toBe(
      "0x72752b96efc67084416198b2e664c77789b6f0e6bcc1590c8254cf05b75f32c3",
    );
  });

  it("rejects semantically invalid terms at the public hash boundary", () => {
    const terms = jobTermsSchema.parse(rawTerms);
    expect(() =>
      hashJobTerms({ ...terms, paymentToken: "0x0000000000000000000000000000000000000000" }),
    ).toThrow();
    expect(() => hashJobTerms({ ...terms, paymentAmount: 0n })).toThrow();
    expect(() =>
      hashJobTerms({ ...terms, verificationMethod: "evm.transaction.v1" }),
    ).toThrow();
  });

  it("remains stable after a JSON serialization and schema-parse round trip", () => {
    const terms = jobTermsSchema.parse(rawTerms);
    const roundTripped = jobTermsSchema.parse(
      JSON.parse(JSON.stringify(rawTerms)),
    );

    expect(hashJobTerms(roundTripped)).toBe(hashJobTerms(terms));
  });

  it("is sensitive to every job terms field", () => {
    const terms = jobTermsSchema.parse(rawTerms);
    const hash = hashJobTerms(terms);
    const changes: Array<(value: JobTerms) => JobTerms> = [
      (value) => ({
        ...value,
        jobType: "onchain.execution.v1",
        verificationMethod: "evm.transaction.v1",
      }),
      (value) => ({
        ...value,
        paymentToken: "0x2222222222222222222222222222222222222222",
      }),
      (value) => ({ ...value, paymentAmount: value.paymentAmount + 1n }),
      (value) => ({ ...value, clientBond: value.clientBond + 1n }),
      (value) => ({ ...value, workerBond: value.workerBond + 1n }),
      (value) => ({ ...value, workDeadline: value.workDeadline + 1 }),
      (value) => ({
        ...value,
        challengeDeadlineSeconds: value.challengeDeadlineSeconds + 1,
      }),
      (value) => ({
        ...value,
        spec: { ...value.spec, blobId: "ipfs://different" },
      }),
      (value) => ({
        ...value,
        spec: {
          ...value.spec,
          contentHash:
            "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        },
      }),
      (value) => ({
        ...value,
        spec: { ...value.spec, schema: "pharos.audit.spec.v2" },
      }),
      (value) => ({
        ...value,
        spec: {
          ...value.spec,
          accessPolicyHash:
            "0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
        },
      }),
    ];

    for (const change of changes) {
      expect(hashJobTerms(change(terms))).not.toBe(hash);
    }
  });
});
