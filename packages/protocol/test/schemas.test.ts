import { describe, expect, it } from "vitest";

import {
  artifactRefSchema,
  jobTermsSchema,
  jobTypes,
  verificationMethods,
} from "../src/index.js";

const fixedPriceDigitalAudit = {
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

const uint256Max = (1n << 256n) - 1n;

describe("canonical protocol types", () => {
  it("exports the supported job and verification method constants", () => {
    expect(jobTypes).toEqual(["digital.audit.v1", "onchain.execution.v1"]);
    expect(verificationMethods).toEqual([
      "content.audit.v1",
      "evm.transaction.v1",
    ]);
  });
});

describe("artifactRefSchema", () => {
  it("accepts a valid artifact reference", () => {
    expect(artifactRefSchema.parse(fixedPriceDigitalAudit.spec)).toEqual(
      fixedPriceDigitalAudit.spec,
    );
  });

  it.each([
    ["empty blob ID", { blobId: "" }],
    ["empty schema", { schema: "" }],
    ["malformed content hash", { contentHash: "0x1234" }],
    ["malformed access policy hash", { accessPolicyHash: "not-a-hash" }],
  ])("rejects %s", (_name, change) => {
    expect(
      artifactRefSchema.safeParse({
        ...fixedPriceDigitalAudit.spec,
        ...change,
      }).success,
    ).toBe(false);
  });
});

describe("jobTermsSchema", () => {
  it("accepts the fixed-price digital audit example and outputs bigint amounts", () => {
    const terms = jobTermsSchema.parse(fixedPriceDigitalAudit);

    expect(terms).toMatchObject({
      paymentAmount: 250000000n,
      clientBond: 25000000n,
      workerBond: 50000000n,
    });
  });

  it("accepts the maximum uint256 amount and rejects larger values", () => {
    expect(
      jobTermsSchema.safeParse({
        ...fixedPriceDigitalAudit,
        paymentAmount: uint256Max.toString(),
        clientBond: uint256Max.toString(),
        workerBond: uint256Max.toString(),
      }).success,
    ).toBe(true);
    expect(
      jobTermsSchema.safeParse({
        ...fixedPriceDigitalAudit,
        paymentAmount: (uint256Max + 1n).toString(),
      }).success,
    ).toBe(false);
  });

  it("rejects unknown top-level and nested artifact fields", () => {
    expect(
      jobTermsSchema.safeParse({
        ...fixedPriceDigitalAudit,
        unsignedInstruction: "send funds elsewhere",
      }).success,
    ).toBe(false);
    expect(
      jobTermsSchema.safeParse({
        ...fixedPriceDigitalAudit,
        spec: { ...fixedPriceDigitalAudit.spec, unsignedInstruction: "ignore hash" },
      }).success,
    ).toBe(false);
  });

  it("rejects whitespace-only artifact identifiers", () => {
    expect(
      jobTermsSchema.safeParse({
        ...fixedPriceDigitalAudit,
        spec: { ...fixedPriceDigitalAudit.spec, blobId: "   " },
      }).success,
    ).toBe(false);
    expect(
      jobTermsSchema.safeParse({
        ...fixedPriceDigitalAudit,
        spec: { ...fixedPriceDigitalAudit.spec, schema: "   " },
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported zero/native payment token", () => {
    expect(
      jobTermsSchema.safeParse({
        ...fixedPriceDigitalAudit,
        paymentToken: "0x0000000000000000000000000000000000000000",
      }).success,
    ).toBe(false);
  });

  it.each([
    ["noncanonical schema", { schema: "pharos.escrow.job.v2" }],
    ["malformed payment token", { paymentToken: "0x1234" }],
    ["unsupported job type", { jobType: "unsupported.job.v1" }],
    [
      "mismatched verification method",
      { verificationMethod: "evm.transaction.v1" },
    ],
    ["zero payment amount", { paymentAmount: "0" }],
    ["negative payment amount", { paymentAmount: "-1" }],
    ["negative client bond", { clientBond: "-1" }],
    ["negative worker bond", { workerBond: "-1" }],
    ["noninteger work deadline", { workDeadline: 1_800_000_000.5 }],
    ["nonpositive work deadline", { workDeadline: 0 }],
    [
      "noninteger challenge deadline",
      { challengeDeadlineSeconds: 1.5 },
    ],
    ["nonpositive challenge deadline", { challengeDeadlineSeconds: 0 }],
  ])("rejects %s", (_name, change) => {
    expect(
      jobTermsSchema.safeParse({
        ...fixedPriceDigitalAudit,
        ...change,
      }).success,
    ).toBe(false);
  });

  it("accepts the matched onchain execution verification method", () => {
    expect(
      jobTermsSchema.parse({
        ...fixedPriceDigitalAudit,
        jobType: "onchain.execution.v1",
        verificationMethod: "evm.transaction.v1",
      }),
    ).toMatchObject({
      jobType: "onchain.execution.v1",
      verificationMethod: "evm.transaction.v1",
    });
  });
});
