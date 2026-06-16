import { ExternalLink, Server } from "lucide-react";
import type { DashboardConfig } from "../config";

const short = (v: string) => `${v.slice(0, 7)}...${v.slice(-5)}`;
export function NetworkRail({ config, serviceStatus }: { config: DashboardConfig; serviceStatus: string }) {
  const links = [["JobManager", config.core.manager], ["Registry", config.core.registry], ["Vault", config.core.vault], ["Receipts", config.core.receipts], ["Demo token", config.token], ["Service wallet", config.serviceWallet]];
  return <aside className="panel network-rail" data-panel="network">
    <div className="panel-title"><span>Atlantic deployment</span><b>Network rail</b></div>
    <div className="service-status" role="status" aria-live="polite"><Server aria-hidden="true" focusable="false" size={18}/><div><strong>Service wallet</strong><span>{serviceStatus}</span></div></div>
    <div className="address-list">{links.map(([label, value]) => <a key={label} href={`${config.explorerUrl}/address/${value}`} rel="noreferrer" target="_blank"><span>{label}</span><code>{short(value)}</code><ExternalLink aria-hidden="true" focusable="false" size={13}/></a>)}</div>
    <div className="boundary"><strong>Trust boundary</strong><p>MetaMask signs client actions. The service wallet is isolated behind validated API actions.</p></div>
  </aside>;
}
