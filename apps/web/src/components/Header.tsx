import { Activity, MousePointerClick, RadioTower } from "lucide-react";

export type DashboardMode = "demo" | "interactive";

export function Header({
  mode,
  onModeChange,
}: {
  mode: DashboardMode;
  onModeChange(mode: DashboardMode): void;
}) {
  return <header className="header">
    <div className="brand">
      <img
        className="brand-mark"
        src="/logo.svg"
        alt="Pharos x402 Escrow"
        width="38"
        height="38"
      />
      <div className="header-brand-copy">
        <strong>Pharos x402 Escrow</strong>
        <span>Atlantic full protocol console</span>
      </div>
    </div>
    <div className="header-actions">
      <span className="network header-telemetry">
        <Activity size={14} aria-hidden="true" />
        Atlantic Testnet
        <i aria-hidden="true" />
      </span>
      <div
        className="mode-switch mode-switch-track"
        role="group"
        aria-label="Dashboard mode"
      >
        <button
          className={mode === "demo" ? "active" : ""}
          type="button"
          aria-pressed={mode === "demo"}
          onClick={() => onModeChange("demo")}
        >
          <RadioTower size={15} aria-hidden="true" /> Live Demo
        </button>
        <button
          className={mode === "interactive" ? "active" : ""}
          type="button"
          aria-pressed={mode === "interactive"}
          onClick={() => onModeChange("interactive")}
        >
          <MousePointerClick size={15} aria-hidden="true" /> Interactive
        </button>
      </div>
    </div>
  </header>;
}
