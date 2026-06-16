import type { Address, PublicClient, WalletClient } from "viem";

import { createJobReads } from "./reads.js";
import { createReceiptReads } from "./receipts.js";
import { createJobWrites } from "./writes.js";
import { createAgentClient } from "./agents.js";
import { createDisputeClient } from "./disputes.js";
import { createReputationClient } from "./reputation.js";

export interface EscrowAddresses {
  manager: Address;
  registry: Address;
  receipts: Address;
  dispute?: Address;
}

export interface Release2Addresses {
  agents: Address;
  reputation: Address;
}

export function createRelease2Client(
  publicClient: PublicClient,
  walletClient: WalletClient,
  addresses: Release2Addresses,
) {
  return {
    agents: createAgentClient(publicClient, walletClient, addresses.agents),
    reputation: createReputationClient(publicClient, walletClient, addresses.reputation),
  };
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
    disputes: createDisputeClient(
      publicClient,
      walletClient,
      addresses.manager,
      addresses.dispute,
    ),
  };
}
