import type { Address, Hash, PublicClient, WalletClient } from "viem";

import { managerAbi, multisigDisputeAbi } from "./abis.js";

export interface OpenDisputeRequest {
  claimHash: Hash;
  evidenceHash: Hash;
  evidenceURI: string;
}

export interface DisputeRuling {
  clientAwardBps: number;
  workerAwardBps: number;
  clientBondSlashBps: number;
  workerBondSlashBps: number;
  rulingHash: Hash;
}

export interface DisputeRecord {
  openedBy: Address;
  openedAt: bigint;
  resolutionDeadline: bigint;
  claimHash: Hash;
  evidenceHash: Hash;
  evidenceURI: string;
  resolved: boolean;
}

export function createDisputeClient(
  publicClient: PublicClient,
  walletClient: WalletClient,
  manager: Address,
  disputeModule?: Address,
) {
  const write = async (
    address: Address,
    abi: typeof managerAbi | typeof multisigDisputeAbi,
    functionName: string,
    args: readonly unknown[],
  ) => {
    const account = walletClient.account;
    if (account === undefined) {
      throw new Error("Wallet client account is required for dispute writes");
    }
    const hash = await walletClient.writeContract({
      account,
      address,
      abi,
      functionName,
      args,
      chain: walletClient.chain,
    } as never);
    await publicClient.waitForTransactionReceipt({ hash });
    return hash;
  };

  return {
    async get(jobId: Hash): Promise<DisputeRecord> {
      return publicClient.readContract({
        address: manager,
        abi: managerAbi,
        functionName: "getDispute",
        args: [jobId],
      });
    },
    open: (jobId: Hash, request: OpenDisputeRequest) =>
      write(manager, managerAbi, "openDispute", [
        jobId,
        request.claimHash,
        request.evidenceHash,
        request.evidenceURI,
      ]),
    addEvidence: (jobId: Hash, evidenceHash: Hash, evidenceURI: string) =>
      write(manager, managerAbi, "addDisputeEvidence", [jobId, evidenceHash, evidenceURI]),
    resolve: (jobId: Hash) => write(manager, managerAbi, "resolveDispute", [jobId]),
    timeout: (jobId: Hash) => write(manager, managerAbi, "timeoutDispute", [jobId]),
    submitRuling(jobId: Hash, ruling: DisputeRuling) {
      if (disputeModule === undefined) {
        throw new Error("Dispute module address is required to submit a ruling");
      }
      return write(disputeModule, multisigDisputeAbi, "submitRuling", [jobId, ruling]);
    },
  };
}
