import type { JobTerms } from "@pharos-escrow/protocol";
import { formatUnits, parseUnits } from "viem";

export function JobForm({ terms, disabled, canCreate, canAssign, canFund, onChange, onCreate, onAssign, onFund }: {
  terms: JobTerms; disabled: boolean; canCreate: boolean; canAssign: boolean; canFund: boolean; onChange(terms: JobTerms): void; onCreate(): void; onAssign(): void; onFund(): void;
}) {
  const amount = (field: "paymentAmount" | "clientBond" | "workerBond", value: string) =>
    onChange({ ...terms, [field]: parseUnits(value || "0", 18) });
  return <section className="panel form-panel" data-panel="job">
    <div className="panel-title"><span>Client workspace</span><b>Direct hire audit</b></div>
    <label>Walrus artifact reference<input value={terms.spec.blobId} onChange={e => onChange({ ...terms, spec: { ...terms.spec, blobId: e.target.value } })}/></label>
    <div className="form-grid">
      <label>Payment<input type="number" value={formatUnits(terms.paymentAmount, 18)} onChange={e => amount("paymentAmount", e.target.value)}/></label>
      <label>Client bond<input type="number" value={formatUnits(terms.clientBond, 18)} onChange={e => amount("clientBond", e.target.value)}/></label>
      <label>Worker bond<input type="number" value={formatUnits(terms.workerBond, 18)} onChange={e => amount("workerBond", e.target.value)}/></label>
      <label>Challenge window<input type="number" value={terms.challengeDeadlineSeconds} onChange={e => onChange({ ...terms, challengeDeadlineSeconds: Number(e.target.value) })}/></label>
    </div>
    <div className="action-stack">
      <button className="primary" disabled={disabled || !canCreate} onClick={onCreate}>1. Sign & relay create intent</button>
      <button disabled={disabled || !canAssign} onClick={onAssign}>2. Assign service worker</button>
      <button disabled={disabled || !canFund} onClick={onFund}>3. Approve & fund escrow</button>
    </div>
  </section>;
}
