import type { PublicClient, WalletClient } from "viem";
import { describe, expect, it, vi } from "vitest";

import { managerAbi, multisigDisputeAbi, receiptAbi } from "../src/abis.js";
import { createDisputeClient } from "../src/disputes.js";

const manager = "0x1000000000000000000000000000000000000000";
const disputeModule = "0x2000000000000000000000000000000000000000";
const account = "0x3000000000000000000000000000000000000000";
const jobId = `0x${"11".repeat(32)}` as const;
const evidenceHash = `0x${"22".repeat(32)}` as const;
const rulingHash = `0x${"33".repeat(32)}` as const;
const transactionHash = `0x${"44".repeat(32)}` as const;

function clients() {
  const readContract = vi.fn();
  const waitForTransactionReceipt = vi.fn().mockResolvedValue({ status: "success" });
  const writeContract = vi.fn().mockResolvedValue(transactionHash);
  return {
    publicClient: {
      readContract,
      waitForTransactionReceipt,
    } as unknown as PublicClient,
    walletClient: {
      account,
      writeContract,
    } as unknown as WalletClient,
    readContract,
    waitForTransactionReceipt,
    writeContract,
  };
}

describe("dispute ABIs", () => {
  it("matches the exact manager dispute functions and events", () => {
    const getDispute = managerAbi.find((item) => item.name === "getDispute");
    expect(getDispute?.outputs[0].components).toEqual([
      { name: "openedBy", type: "address" },
      { name: "openedAt", type: "uint64" },
      { name: "resolutionDeadline", type: "uint64" },
      { name: "claimHash", type: "bytes32" },
      { name: "evidenceHash", type: "bytes32" },
      { name: "evidenceURI", type: "string" },
      { name: "resolved", type: "bool" },
    ]);
    expect(
      managerAbi
        .filter((item) => item.type === "function")
        .map((item) => item.name)
        .filter((name) => name.toLowerCase().includes("dispute")),
    ).toEqual([
      "getDispute",
      "openDispute",
      "addDisputeEvidence",
      "resolveDispute",
      "timeoutDispute",
    ]);
    expect(
      managerAbi
        .filter((item) => item.type === "event")
        .map((item) => item.name),
    ).toEqual([
      "DisputeOpened",
      "DisputeEvidenceAdded",
      "DisputeResolved",
      "DisputeTimedOut",
    ]);
  });

  it("matches the exact multisig ruling tuple and keeps the receipt synchronized", () => {
    const submitRuling = multisigDisputeAbi.find((item) => item.name === "submitRuling");
    const getRuling = multisigDisputeAbi.find((item) => item.name === "getRuling");
    const rulingComponents = [
      { name: "clientAwardBps", type: "uint16" },
      { name: "workerAwardBps", type: "uint16" },
      { name: "clientBondSlashBps", type: "uint16" },
      { name: "workerBondSlashBps", type: "uint16" },
      { name: "rulingHash", type: "bytes32" },
    ];
    expect(submitRuling?.inputs[1].components).toEqual(rulingComponents);
    expect(getRuling?.outputs).toEqual([
      { name: "ruling", type: "tuple", components: rulingComponents },
      { name: "exists", type: "bool" },
    ]);
    expect(multisigDisputeAbi.map((item) => item.name)).toEqual([
      "arbitrator",
      "submitRuling",
      "getRuling",
      "RulingSubmitted",
    ]);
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
});

describe("dispute client edge paths", () => {
  it("sends timeout and the exact ruling tuple, waits for receipts, and returns hashes", async () => {
    const fixture = clients();
    const disputes = createDisputeClient(
      fixture.publicClient,
      fixture.walletClient,
      manager,
      disputeModule,
    );
    const ruling = {
      clientAwardBps: 6_000,
      workerAwardBps: 4_000,
      clientBondSlashBps: 1_000,
      workerBondSlashBps: 2_000,
      rulingHash,
    };

    await expect(disputes.timeout(jobId)).resolves.toBe(transactionHash);
    await expect(disputes.submitRuling(jobId, ruling)).resolves.toBe(transactionHash);

    expect(fixture.writeContract).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        account,
        address: manager,
        functionName: "timeoutDispute",
        args: [jobId],
      }),
    );
    expect(fixture.writeContract).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        account,
        address: disputeModule,
        functionName: "submitRuling",
        args: [jobId, ruling],
      }),
    );
    expect(fixture.waitForTransactionReceipt).toHaveBeenCalledTimes(2);
    expect(fixture.waitForTransactionReceipt).toHaveBeenNthCalledWith(1, {
      hash: transactionHash,
    });
  });

  it("rejects ruling submission without a configured dispute module", () => {
    const fixture = clients();
    const disputes = createDisputeClient(
      fixture.publicClient,
      fixture.walletClient,
      manager,
    );

    expect(() =>
      disputes.submitRuling(jobId, {
        clientAwardBps: 10_000,
        workerAwardBps: 0,
        clientBondSlashBps: 0,
        workerBondSlashBps: 0,
        rulingHash,
      }),
    ).toThrow("Dispute module address is required to submit a ruling");
    expect(fixture.writeContract).not.toHaveBeenCalled();
  });

  it("rejects writes without a wallet account", async () => {
    const fixture = clients();
    const disputes = createDisputeClient(
      fixture.publicClient,
      { writeContract: fixture.writeContract } as unknown as WalletClient,
      manager,
      disputeModule,
    );

    await expect(
      disputes.addEvidence(jobId, evidenceHash, "walrus://evidence"),
    ).rejects.toThrow("Wallet client account is required for dispute writes");
    expect(fixture.writeContract).not.toHaveBeenCalled();
  });

  it("propagates transaction submission and receipt failures", async () => {
    const submission = clients();
    const submissionError = new Error("submission reverted");
    submission.writeContract.mockRejectedValueOnce(submissionError);
    await expect(
      createDisputeClient(
        submission.publicClient,
        submission.walletClient,
        manager,
        disputeModule,
      ).resolve(jobId),
    ).rejects.toBe(submissionError);

    const receipt = clients();
    const receiptError = new Error("receipt failed");
    receipt.waitForTransactionReceipt.mockRejectedValueOnce(receiptError);
    await expect(
      createDisputeClient(
        receipt.publicClient,
        receipt.walletClient,
        manager,
        disputeModule,
      ).open(jobId, {
        claimHash: rulingHash,
        evidenceHash,
        evidenceURI: "walrus://evidence",
      }),
    ).rejects.toBe(receiptError);
  });
});
