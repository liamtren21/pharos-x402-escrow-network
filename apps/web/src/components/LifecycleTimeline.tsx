import { Check, LoaderCircle, Play } from "lucide-react";

const steps = [
  ["Create", "Client signs; service relays"],
  ["Assign", "Client freezes worker and modules"],
  ["Fund", "Client locks payment and bond"],
  ["Accept", "Worker locks its bond"],
  ["Start", "Worker begins audit"],
  ["Submit", "Worker publishes result hash"],
  ["Verify", "Static verifier confirms artifact"],
  ["Settle", "Client accepts and receipt is recorded"],
] as const;

export function LifecycleTimeline({ progress, busy, hashes, onService, onSettle }: {
  progress: number; busy?: string; hashes: Record<string, string>; onService(action: "accept"|"start"|"submit"|"verify"): void; onSettle(): void;
}) {
  const actions = ["accept", "start", "submit", "verify"] as const;
  return <section className="panel lifecycle">
    <div className="panel-title"><span>Live execution</span><b>Escrow lifecycle</b></div>
    <div className="timeline">
      {steps.map(([name, detail], index) => {
        const stepState = progress > index ? "complete" : progress === index ? "active" : "pending";
        const done = stepState === "complete", active = stepState === "active";
        return <div
          aria-current={active ? "step" : undefined}
          className={`step ${done ? "done" : ""} ${active ? "active" : ""}`}
          data-step-state={stepState}
          key={name}
        >
          <div className="step-node">
            <span aria-hidden="true" className="step-signal">
              {done ? <Check size={15} aria-hidden="true" focusable="false" /> : busy === name.toLowerCase() ? <LoaderCircle aria-hidden="true" className="spin" focusable="false" size={15} /> : index + 1}
            </span>
          </div>
          <div className="step-copy"><strong>{name}</strong><span>{detail}</span>{hashes[name.toLowerCase()] && <code>{hashes[name.toLowerCase()].slice(0, 18)}...</code>}</div>
          {index >= 3 && index <= 6 && <button disabled={!active || !!busy} onClick={() => onService(actions[index - 3])}><Play aria-hidden="true" focusable="false" size={13}/> Execute</button>}
          {index === 7 && <button disabled={!active || !!busy} onClick={onSettle}><Play aria-hidden="true" focusable="false" size={13}/> Settle</button>}
        </div>;
      })}
    </div>
  </section>;
}
