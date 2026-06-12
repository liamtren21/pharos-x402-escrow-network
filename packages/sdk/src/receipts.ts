import { hashSettlementReceipt, type SettlementReceipt } from "@pharos-escrow/protocol";
import type { Address, Hash, PublicClient } from "viem";

import { receiptAbi } from "./abis.js";

export function createReceiptReads(publicClient: PublicClient, receipts: Address) {
  return {
    get(jobId: Hash) {
      return publicClient.readContract({
        address: receipts,
        abi: receiptAbi,
        functionName: "getReceipt",
        args: [jobId],
      });
    },
    async verifyHash(jobId: Hash) {
      const receipt = await this.get(jobId);
      const onchain = await publicClient.readContract({
        address: receipts,
        abi: receiptAbi,
        functionName: "receiptHash",
        args: [jobId],
      });
      const normalized: SettlementReceipt = {
        ...receipt,
        timestamp: Number(receipt.timestamp),
      };
      return onchain === hashSettlementReceipt(normalized);
    },
  };
}
