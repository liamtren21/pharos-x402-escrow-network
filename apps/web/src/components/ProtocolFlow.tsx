import {
  BadgeCheck,
  Bot,
  Database,
  FileKey,
  Landmark,
  ShieldCheck,
} from "lucide-react";

import { demoStages, type DemoStageId } from "../demo/model.js";

const icons = {
  identity: Bot,
  x402: ShieldCheck,
  escrow: Landmark,
  walrus: FileKey,
  settlement: BadgeCheck,
  reputation: Database,
};

const routeGeometries = {
  desktop: [
    "M24.3 19.4 L75.7 11.5",
    "M75.7 11.5 L24.3 50.9",
    "M24.3 50.9 L75.7 43",
    "M75.7 43 L24.3 82.4",
    "M24.3 82.4 L75.7 74.5",
  ],
  tablet: [
    "M15.5 17.3 L50 17.3",
    "M50 17.3 L84.5 17.3",
    "M84.5 17.3 L15.5 63.2",
    "M15.5 63.2 L50 63.2",
    "M50 63.2 L84.5 63.2",
  ],
  mobile: [
    "M25.5 11.7 L74.5 11.7",
    "M74.5 11.7 L25.5 43.6",
    "M25.5 43.6 L74.5 43.6",
    "M74.5 43.6 L25.5 75.5",
    "M25.5 75.5 L74.5 75.5",
  ],
} as const;

function ProtocolRoute({ activeIndex }: { activeIndex: number }) {
  return (
    <li className="protocol-route-layer" aria-hidden="true">
      {Object.entries(routeGeometries).map(([viewport, segments]) => (
        <svg
          className={`protocol-route protocol-route-${viewport}`}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          key={viewport}
        >
          {segments.map((path, index) => {
            const state = index < activeIndex
              ? "complete"
              : index === activeIndex
                ? "active"
                : "pending";
            return (
              <path
                className={`protocol-route-segment is-${state}`}
                d={path}
                key={path}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>
      ))}
    </li>
  );
}

export function ProtocolFlow({
  activeStage,
  paused,
}: {
  activeStage: DemoStageId;
  paused: boolean;
}) {
  const activeIndex = demoStages.findIndex((stage) => stage.id === activeStage);
  return (
    <ol className={`protocol-flow ${paused ? "is-paused" : ""}`}>
      <ProtocolRoute activeIndex={activeIndex} />
      {demoStages.map((stage, index) => {
        const Icon = icons[stage.id];
        const state =
          index < activeIndex ? "complete" : index === activeIndex ? "active" : "pending";
        return (
          <li
            className={`flow-stage is-${state} tone-${stage.color}`}
            key={stage.id}
            aria-current={state === "active" ? "step" : undefined}
          >
            <div className="flow-node">
              <span className="flow-node-ring" aria-hidden="true" />
              <span className="flow-node-pulse" aria-hidden="true" />
              <Icon size={19} aria-hidden="true" />
            </div>
            <div className="flow-label">
              <strong>{stage.label}</strong>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
