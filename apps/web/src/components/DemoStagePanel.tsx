import { ArrowRight, CheckCircle2, Radio } from "lucide-react";

import type { ProjectedDemoStage } from "../demo/model.js";

export function DemoStagePanel({
  stage,
  loop,
  liveValue,
  liveHref,
  scenarioLabel,
}: {
  stage: ProjectedDemoStage;
  loop: number;
  liveValue: string;
  liveHref?: string;
  scenarioLabel: string;
}) {
  const simulated = stage.simulated === true;
  return (
    <section className={`demo-stage-panel tone-${stage.color}`}>
      <div className="stage-sequence">
        <span>Loop {String(loop).padStart(2, "0")}</span>
        <div className="stage-badges">
          <span className="scenario-name">{scenarioLabel}</span>
          {simulated ? <span className="simulation-badge">Scenario simulation</span> : null}
          <span className="stage-live"><Radio size={12} aria-hidden="true" /> Live testnet data</span>
        </div>
      </div>
      <div className="stage-main">
        <div className="stage-copy">
          <span className="stage-system">{stage.system}</span>
          <h2 aria-live="polite">{stage.label}</h2>
          <p>{stage.action}</p>
        </div>
        <ArrowRight className="stage-arrow" size={34} aria-hidden="true" />
        <div className="stage-result stage-result-copy">
          <CheckCircle2 size={20} aria-hidden="true" />
          <div>
            <span>Protocol result</span>
            <strong>{stage.result}</strong>
          </div>
        </div>
      </div>
      <div className="stage-live-value stage-evidence">
        <span>Current network evidence</span>
        {liveHref ? (
          <a href={liveHref} target="_blank" rel="noreferrer">
            <code>{liveValue}</code>
          </a>
        ) : (
          <code>{liveValue}</code>
        )}
      </div>
    </section>
  );
}
