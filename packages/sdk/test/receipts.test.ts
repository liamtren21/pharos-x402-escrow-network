import type { PublicClient } from "viem";
import { describe, expect, it, vi } from "vitest";

import { receiptAbi } from "../src/abis.js";
import { createReceiptReads } from "../src/receipts.js";

const jobId = `0x${"11".repeat(32)}` as const;
const receiptHash = "0x7be40f2c7a68c761ec9852ad03cefbfaf162f9c776b2e751a17aaee0f376d737";
const receipt = {
  jobId,
  terminalState: 8,
  paymentAmount: 1_000n,
  treasuryFee: 10n,
  clientBond: 50n,
  workerBond: 25n,
  resultHash: `0x${"22".repeat(32)}`,
  evidenceHash: `0x${"33".repeat(32)}`,
  timestamp: 1_700_000_000n,
  disputeClaimHash: `0x${"44".repeat(32)}`,
  disputeEvidenceHash: `0x${"55".repeat(32)}`,
  rulingHash: `0x${"66".repeat(32)}`,
  settlementHash: `0x${"77".repeat(32)}`,
} as const;

describe("receipt reads", () => {
  it("declares all SettlementReceipt fields in Solidity order", () => {
    const getReceipt = receiptAbi.find((item) => item.name === "getReceipt");
    expect(getReceipt?.outputs[0].components.map((component) => component.name)).toEqual([
      "jobId",
      "terminalState",
      "paymentAmount",
      "treasuryFee",
      "clientBond",
      "workerBond",
      "resultHash",
      "evidenceHash",
      "timestamp",
      "disputeClaimHash",
      "disputeEvidenceHash",
      "rulingHash",
      "settlementHash",
    ]);
  });

  it("normalizes and verifies the complete receipt commitment", async () => {
    const readContract = vi.fn().mockResolvedValueOnce(receipt).mockResolvedValueOnce(receiptHash);
    const reads = createReceiptReads(
      { readContract } as unknown as PublicClient,
      "0x1000000000000000000000000000000000000000",
    );

    await expect(reads.verifyHash(jobId)).resolves.toBe(true);
  });
});
