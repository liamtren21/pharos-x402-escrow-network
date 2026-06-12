import { describe, expect, it } from "vitest";

import {
  createJobIntentTypes,
  hashCreateJobIntent,
  hashSubmitResultIntent,
  submitResultIntentTypes,
  type CreateJobIntent,
  type SubmitResultIntent,
} from "../src/index.js";

const verifyingContract = "0x1111111111111111111111111111111111111111";
const otherVerifyingContract = "0x2222222222222222222222222222222222222222";

const createJobIntent: CreateJobIntent = {
  client: "0x3333333333333333333333333333333333333333",
  termsHash:
    "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  nonce: 7n,
  deadline: 1_800_000_000n,
};

const submitResultIntent: SubmitResultIntent = {
  worker: "0x4444444444444444444444444444444444444444",
  jobId:
    "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  resultHash:
    "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  artifactHash:
    "0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
  nonce: 8n,
  deadline: 1_800_000_100n,
};

describe("EIP-712 typed data definitions", () => {
  it("exports the canonical CreateJobIntent fields", () => {
    expect(createJobIntentTypes.CreateJobIntent).toEqual([
      { name: "client", type: "address" },
      { name: "termsHash", type: "bytes32" },
      { name: "nonce", type: "uint256" },
      { name: "deadline", type: "uint64" },
    ]);
  });

  it("exports the canonical SubmitResultIntent fields", () => {
    expect(submitResultIntentTypes.SubmitResultIntent).toEqual([
      { name: "worker", type: "address" },
      { name: "jobId", type: "bytes32" },
      { name: "resultHash", type: "bytes32" },
      { name: "artifactHash", type: "bytes32" },
      { name: "nonce", type: "uint256" },
      { name: "deadline", type: "uint64" },
    ]);
  });
});

describe("hashCreateJobIntent", () => {
  it("matches the canonical known-answer vector", () => {
    expect(hashCreateJobIntent(createJobIntent, 8453, verifyingContract)).toBe(
      "0x9932060537329b4fc0afc57224bacca5e84723916f55ad4f4c8d0e4baddc3284",
    );
  });

  it("is deterministic", () => {
    expect(hashCreateJobIntent(createJobIntent, 8453, verifyingContract)).toBe(
      hashCreateJobIntent(createJobIntent, 8453, verifyingContract),
    );
  });

  it.each([
    ["chain ID", () => hashCreateJobIntent(createJobIntent, 8454, verifyingContract)],
    [
      "verifying contract",
      () => hashCreateJobIntent(createJobIntent, 8453, otherVerifyingContract),
    ],
    [
      "client",
      () =>
        hashCreateJobIntent(
          {
            ...createJobIntent,
            client: "0x5555555555555555555555555555555555555555",
          },
          8453,
          verifyingContract,
        ),
    ],
    [
      "terms hash",
      () =>
        hashCreateJobIntent(
          {
            ...createJobIntent,
            termsHash:
              "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
          },
          8453,
          verifyingContract,
        ),
    ],
    [
      "nonce",
      () =>
        hashCreateJobIntent(
          { ...createJobIntent, nonce: createJobIntent.nonce + 1n },
          8453,
          verifyingContract,
        ),
    ],
    [
      "deadline",
      () =>
        hashCreateJobIntent(
          { ...createJobIntent, deadline: createJobIntent.deadline + 1n },
          8453,
          verifyingContract,
        ),
    ],
  ])("is sensitive to %s", (_name, changedHash) => {
    expect(changedHash()).not.toBe(
      hashCreateJobIntent(createJobIntent, 8453, verifyingContract),
    );
  });
});

describe("hashSubmitResultIntent", () => {
  it("matches the canonical known-answer vector", () => {
    expect(
      hashSubmitResultIntent(submitResultIntent, 8453, verifyingContract),
    ).toBe("0xe87392b537848f2a8767bdabc5dac15c01df409a78111f828ba37cae68f81582");
  });

  it("is deterministic", () => {
    expect(
      hashSubmitResultIntent(submitResultIntent, 8453, verifyingContract),
    ).toBe(hashSubmitResultIntent(submitResultIntent, 8453, verifyingContract));
  });

  it.each([
    [
      "chain ID",
      () => hashSubmitResultIntent(submitResultIntent, 8454, verifyingContract),
    ],
    [
      "verifying contract",
      () =>
        hashSubmitResultIntent(
          submitResultIntent,
          8453,
          otherVerifyingContract,
        ),
    ],
    [
      "worker",
      () =>
        hashSubmitResultIntent(
          {
            ...submitResultIntent,
            worker: "0x5555555555555555555555555555555555555555",
          },
          8453,
          verifyingContract,
        ),
    ],
    [
      "job ID",
      () =>
        hashSubmitResultIntent(
          {
            ...submitResultIntent,
            jobId:
              "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
          },
          8453,
          verifyingContract,
        ),
    ],
    [
      "result hash",
      () =>
        hashSubmitResultIntent(
          {
            ...submitResultIntent,
            resultHash:
              "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
          },
          8453,
          verifyingContract,
        ),
    ],
    [
      "artifact hash",
      () =>
        hashSubmitResultIntent(
          {
            ...submitResultIntent,
            artifactHash:
              "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab",
          },
          8453,
          verifyingContract,
        ),
    ],
    [
      "nonce",
      () =>
        hashSubmitResultIntent(
          { ...submitResultIntent, nonce: submitResultIntent.nonce + 1n },
          8453,
          verifyingContract,
        ),
    ],
    [
      "deadline",
      () =>
        hashSubmitResultIntent(
          { ...submitResultIntent, deadline: submitResultIntent.deadline + 1n },
          8453,
          verifyingContract,
        ),
    ],
  ])("is sensitive to %s", (_name, changedHash) => {
    expect(changedHash()).not.toBe(
      hashSubmitResultIntent(submitResultIntent, 8453, verifyingContract),
    );
  });
});
