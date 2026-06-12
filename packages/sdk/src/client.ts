import type { Address, PublicClient, WalletClient } from "viem";

import { createJobReads } from "./reads.js";
import { createReceiptReads } from "./receipts.js";
import { createJobWrites } from "./writes.js";

export interface EscrowAddresses {
  manager: Address;
  registry: Address;
  receipts: Address;
}

export function createEscrowClient(
  publicClient: PublicClient,
  walletClient: WalletClient,
  addresses: EscrowAddresses,
) {
  return {
    jobs: {
      ...createJobReads(publicClient, addresses.registry),
      ...createJobWrites(publicClient, walletClient, addresses.manager, addresses.registry),
    },
    receipts: createReceiptReads(publicClient, addresses.receipts),
  };
}
