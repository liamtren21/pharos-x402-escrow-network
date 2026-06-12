import { describe, expect, it } from "vitest";

import {
  hashArtifactRef,
  hashJobTerms,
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

describe("hashJobTerms", () => {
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
      (value) => ({ ...value, schema: "pharos.escrow.job.v2" as never }),
      (value) => ({
        ...value,
        jobType: "onchain.execution.v1",
        verificationMethod: "evm.transaction.v1",
      }),
      (value) => ({
        ...value,
        verificationMethod: "evm.transaction.v1" as never,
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
