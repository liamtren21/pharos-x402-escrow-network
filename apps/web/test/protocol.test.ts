import { describe, expect, it } from "vitest";
import { hashSettlementReceipt, type SettlementReceipt } from "@pharos-escrow/protocol";

describe("receipt verification boundary", () => {
  it("produces deterministic local hashes for on-chain comparison", () => {
    const receipt: SettlementReceipt = {
      jobId: `0x${"11".repeat(32)}`,
      terminalState: 8,
      paymentAmount: 100n,
      treasuryFee: 1n,
      clientBond: 5n,
      workerBond: 2n,
      resultHash: `0x${"22".repeat(32)}`,
      evidenceHash: `0x${"33".repeat(32)}`,
      timestamp: 123,
      disputeClaimHash: `0x${"44".repeat(32)}`,
      disputeEvidenceHash: `0x${"55".repeat(32)}`,
      rulingHash: `0x${"66".repeat(32)}`,
      settlementHash: `0x${"77".repeat(32)}`,
    };
    expect(hashSettlementReceipt(receipt)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(hashSettlementReceipt(receipt)).toBe(hashSettlementReceipt({ ...receipt }));
  });
});
