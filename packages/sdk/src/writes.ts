import type { JobTerms } from "@pharos-escrow/protocol";
import { parseEventLogs, type Address, type Hash, type Hex, type PublicClient, type WalletClient } from "viem";

import { managerAbi, registryAbi } from "./abis.js";

export interface ModuleSet {
  assignment: Address;
  payment: Address;
  verifier: Address;
  dispute: Address;
  bond: Address;
  fee: Address;
}

export interface CreateJobRequest {
  terms: JobTerms;
  client: Address;
  nonce: bigint;
  deadline: number;
  signature: Hex;
}

export function createJobWrites(
  publicClient: PublicClient,
  walletClient: WalletClient,
  manager: Address,
  registry: Address,
) {
  const write = async (functionName: string, args: readonly unknown[]) => {
    const hash = await walletClient.writeContract({
      account: walletClient.account!,
      address: manager,
      abi: managerAbi,
      functionName,
      args,
      chain: walletClient.chain,
    } as never);
    await publicClient.waitForTransactionReceipt({ hash });
    return hash;
  };

  return {
    async create(request: CreateJobRequest) {
      const canonicalTerms = {
        ...request.terms,
        workDeadline: BigInt(request.terms.workDeadline),
        challengeDeadlineSeconds: BigInt(request.terms.challengeDeadlineSeconds),
      };
      const hash = await walletClient.writeContract({
        account: walletClient.account!,
        address: manager,
        abi: managerAbi,
        functionName: "createJob",
        args: [
        canonicalTerms,
        request.client,
        request.nonce,
        BigInt(request.deadline),
        request.signature,
        ],
        chain: walletClient.chain,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const [event] = parseEventLogs({
        abi: registryAbi,
        eventName: "JobCreated",
        logs: receipt.logs,
      }).filter((log) => log.address.toLowerCase() === registry.toLowerCase());
      if (event === undefined) {
        throw new Error("JobCreated event was not emitted by the configured registry");
      }
      return event.args.jobId;
    },
    open: (jobId: Hash) => write("openJob", [jobId]),
    assignDirect: (jobId: Hash, worker: Address, modules: ModuleSet) =>
      write("assignDirect", [jobId, worker, modules]),
    fund: (jobId: Hash) => write("fundJob", [jobId]),
    acceptAssignment: (jobId: Hash) => write("acceptAssignment", [jobId]),
    start: (jobId: Hash) => write("startWork", [jobId]),
    submit: (jobId: Hash, resultHash: Hash, proof: Hex = "0x") =>
      write("submitResult", [jobId, resultHash, proof]),
    verify: (jobId: Hash) => write("verifyResult", [jobId]),
    acceptResult: (jobId: Hash) => write("acceptResult", [jobId]),
    settleAfterWindow: (jobId: Hash) => write("settleAfterChallengeWindow", [jobId]),
  };
}
