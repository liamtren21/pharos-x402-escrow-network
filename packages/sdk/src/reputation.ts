import type { Address, Hash, PublicClient, WalletClient } from "viem";

import { reputationRegistryAbi } from "./abis.js";

export function createReputationClient(
  publicClient: PublicClient,
  walletClient: WalletClient,
  registry: Address,
) {
  return {
    get: (agent: Address) =>
      publicClient.readContract({
        address: registry,
        abi: reputationRegistryAbi,
        functionName: "getReputation",
        args: [agent],
      }),
    async record(
      jobId: Hash,
      agent: Address,
      verified: boolean,
      disputed: boolean,
      responseSeconds: bigint,
    ) {
      const hash = await walletClient.writeContract({
        account: walletClient.account!,
        address: registry,
        abi: reputationRegistryAbi,
        functionName: "recordContribution",
        args: [jobId, agent, verified, disputed, responseSeconds],
        chain: walletClient.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      return hash;
    },
  };
}
