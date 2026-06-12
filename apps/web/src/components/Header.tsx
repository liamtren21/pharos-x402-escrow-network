import { Activity, Wallet } from "lucide-react";

export function Header({ account, onConnect }: { account?: string; onConnect(): void }) {
  return <header className="header">
    <div className="brand"><span className="brand-mark">P</span><div><strong>Pharos x402 Escrow</strong><span>Interactive Atlantic protocol console</span></div></div>
    <div className="header-actions">
      <span className="network"><Activity size={14}/> Atlantic Testnet <i /></span>
      <button className="connect" onClick={onConnect}><Wallet size={16}/>{account ? `${account.slice(0, 6)}...${account.slice(-4)}` : "Connect MetaMask"}</button>
    </div>
  </header>;
}
