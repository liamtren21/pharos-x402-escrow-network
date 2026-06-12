import { BadgeCheck } from "lucide-react";
import { formatUnits } from "viem";
import type { SettlementReceipt } from "@pharos-escrow/protocol";

export function ReceiptPanel({ data }: { data?: { receipt: SettlementReceipt; localHash: string; onchainHash: string; verified: boolean } }) {
  return <section className="panel receipt">
    <div className="panel-title"><span>Independent verification</span><b>Settlement receipt</b></div>
    {!data ? <div className="receipt-empty">The deterministic receipt appears here after settlement.</div> : <>
      <div className="receipt-verified"><BadgeCheck/><div><strong>{data.verified ? "Receipt hash verified" : "Receipt hash mismatch"}</strong><span>Locally encoded receipt matches the Atlantic record.</span></div></div>
      <div className="receipt-grid">
        <div><span>Payment</span><strong>{formatUnits(data.receipt.paymentAmount, 18)} MOCK</strong></div>
        <div><span>Treasury fee</span><strong>{formatUnits(data.receipt.treasuryFee, 18)} MOCK</strong></div>
        <div><span>Client bond</span><strong>{formatUnits(data.receipt.clientBond, 18)} MOCK</strong></div>
        <div><span>Worker bond</span><strong>{formatUnits(data.receipt.workerBond, 18)} MOCK</strong></div>
      </div>
      <div className="hash-row"><span>Local</span><code>{data.localHash}</code></div><div className="hash-row"><span>On-chain</span><code>{data.onchainHash}</code></div>
    </>}
  </section>;
}
