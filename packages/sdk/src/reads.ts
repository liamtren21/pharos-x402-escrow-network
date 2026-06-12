import type { Address, Hash, PublicClient } from "viem";

import { registryAbi } from "./abis.js";

export function createJobReads(publicClient: PublicClient, registry: Address) {
  return {
    get(jobId: Hash) {
      return publicClient.readContract({
        address: registry,
        abi: registryAbi,
        functionName: "getJob",
        args: [jobId],
      });
    },
  };
}
