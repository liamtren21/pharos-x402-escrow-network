import type { Address, Hash, PublicClient, WalletClient } from "viem";

import { agentRegistryAbi } from "./abis.js";

export function createAgentClient(
  publicClient: PublicClient,
  walletClient: WalletClient,
  registry: Address,
) {
  const write = async (functionName: string, args: readonly unknown[]) => {
    const hash = await walletClient.writeContract({
      account: walletClient.account!,
      address: registry,
      abi: agentRegistryAbi,
      functionName,
      args,
      chain: walletClient.chain,
    } as never);
    await publicClient.waitForTransactionReceipt({ hash });
    return hash;
  };
  return {
    get: (agentId: Hash) =>
      publicClient.readContract({
        address: registry,
        abi: agentRegistryAbi,
        functionName: "getAgent",
        args: [agentId],
      }),
    hasCapability: (agentId: Hash, capabilityHash: Hash) =>
      publicClient.readContract({
        address: registry,
        abi: agentRegistryAbi,
        functionName: "hasCapability",
        args: [agentId, capabilityHash],
      }),
    register: (agentId: Hash, metadataHash: Hash, endpointHash: Hash, capabilities: Hash[]) =>
      write("register", [agentId, metadataHash, endpointHash, capabilities]),
    updateProfile: (agentId: Hash, metadataHash: Hash, endpointHash: Hash) =>
      write("updateProfile", [agentId, metadataHash, endpointHash]),
    setCapability: (agentId: Hash, capabilityHash: Hash, enabled: boolean) =>
      write("setCapability", [agentId, capabilityHash, enabled]),
    proposeOperator: (agentId: Hash, nextOperator: Address) =>
      write("proposeOperator", [agentId, nextOperator]),
    acceptOperator: (agentId: Hash) => write("acceptOperator", [agentId]),
  };
}
