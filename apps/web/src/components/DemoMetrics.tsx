import {
  Bot,
  BriefcaseBusiness,
  CircleCheckBig,
  Coins,
  RotateCcw,
  Scale,
} from "lucide-react";
import { formatUnits } from "viem";

import type { DemoSnapshot } from "../demo/api.js";
import {
  demoStages,
  type DemoPlaybackScenario,
  type DemoStageId,
} from "../demo/model.js";

const demoJobValue = 100n * 10n ** 18n;

const disputeSettledValue: Partial<Record<DemoPlaybackScenario, bigint>> = {
  "dispute-worker-win": 1_000n * 10n ** 18n,
  "dispute-client-win": 0n,
  "dispute-split": 400n * 10n ** 18n,
  "dispute-timeout": 0n,
};

export function DemoMetrics({
  snapshot,
  loops,
  scenario,
  stageId,
}: {
  snapshot?: DemoSnapshot;
  loops: number;
  scenario: DemoPlaybackScenario;
  stageId: DemoStageId;
}) {
  const stageIndex = demoStages.findIndex((stage) => stage.id === stageId);
  const settlementIndex = demoStages.findIndex(
    (stage) => stage.id === "settlement",
  );
  const rejected = scenario === "security";
  const terminal = !rejected && stageIndex >= settlementIndex;
  const isDispute = scenario.startsWith("dispute-");
  const refunded = scenario === "dispute-timeout" && terminal;
  const disputed = isDispute && terminal && !refunded;
  const verified = terminal && scenario !== "dispute-client-win" && !refunded;
  const settledValue = isDispute
    ? (disputeSettledValue[scenario] ?? 0n)
    : demoJobValue;
  const active = rejected ? 0 : 1;
  const metrics = [
    {
      id: "active",
      label: "Active agents",
      value: String(active),
      baseline: snapshot ? String(snapshot.activeAgents) : "--",
      icon: Bot,
    },
    {
      id: "completed",
      label: "Completed jobs",
      value: terminal ? "1" : "0",
      baseline: snapshot ? String(snapshot.completedJobs) : "--",
      icon: BriefcaseBusiness,
    },
    {
      id: "verified",
      label: "Verified results",
      value: verified ? "1" : "0",
      baseline: snapshot ? String(snapshot.verifiedJobs) : "--",
      icon: CircleCheckBig,
    },
    {
      id: "settled",
      label: "Settled value",
      value: terminal ? `${formatUnits(settledValue, 18)} MOCK` : "0 MOCK",
      baseline: snapshot
        ? `${Number(formatUnits(snapshot.settledValue, 18)).toLocaleString()} MOCK`
        : "--",
      icon: Coins,
    },
    {
      id: "disputed",
      label: "Disputed jobs",
      value: disputed ? "1" : "0",
      baseline: snapshot ? String(snapshot.disputes.length) : "--",
      icon: Scale,
    },
    {
      id: "refunded",
      label: "Refunded jobs",
      value: refunded ? "1" : "0",
      baseline: snapshot
        ? String(snapshot.disputes.filter((dispute) => dispute.status === "timed_out").length)
        : "--",
      icon: RotateCcw,
    },
  ];

  return (
    <section className="demo-metrics" aria-label="Current demo loop metrics">
      {metrics.map(({ id, label, value, baseline, icon: Icon }) => (
        <div className="metric" data-metric={id} key={label}>
          <Icon size={17} />
          <span>{label}</span>
          <strong>{value}</strong>
          <small>Live baseline: {baseline}</small>
        </div>
      ))}
      <div className="metric loop-count">
        <span>Demo loops</span>
        <strong>{loops}</strong>
      </div>
    </section>
  );
}
