import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";

import {
  loadDemoSnapshot as loadPublicSnapshot,
  RELEASE2_GATEWAY_URL,
  type DemoSnapshot,
  type DemoDispute,
} from "../demo/api.js";
import {
  appendDemoEvent,
  demoScenarios,
  nextDemoScenario,
  nextDemoStage,
  projectDemoStage,
  stageDuration,
  type DemoEvent,
  type DemoPlaybackScenario,
  type DemoScenarioId,
  type DemoSpeed,
  type DemoStageId,
} from "../demo/model.js";
import { DemoControls } from "./DemoControls.js";
import { DemoEventLog } from "./DemoEventLog.js";
import { DemoMetrics } from "./DemoMetrics.js";
import { DemoStagePanel } from "./DemoStagePanel.js";
import { ProtocolFlow } from "./ProtocolFlow.js";

const initialStage: DemoStageId = "identity";

const disputeScenarioMatch: Partial<
  Record<DemoPlaybackScenario, { evidencePart: string; status: DemoDispute["status"] }>
> = {
  "dispute-worker-win": { evidencePart: "worker-100", status: "resolved" },
  "dispute-client-win": { evidencePart: "client-100", status: "resolved" },
  "dispute-split": { evidencePart: "split-6000-4000", status: "resolved" },
  "dispute-timeout": { evidencePart: "timeout", status: "timed_out" },
};

const disputeAllocations: Partial<Record<DemoPlaybackScenario, string>> = {
  "dispute-worker-win": "Client 50 / Worker 1015 / Treasury 10",
  "dispute-client-win": "Client 1050 / Worker 25 / Treasury 0",
  "dispute-split": "Client 650 / Worker 421 / Treasury 4",
  "dispute-timeout": "Client 1050 / Worker 25 / Treasury 0",
};

function disputeForScenario(
  disputes: readonly DemoDispute[],
  scenario: DemoPlaybackScenario,
): DemoDispute | undefined {
  const match = disputeScenarioMatch[scenario];
  if (!match) return undefined;
  return disputes
    .filter(
      (dispute) =>
        dispute.status === match.status
        && dispute.evidence_uri.includes(match.evidencePart),
    )
    .sort((left, right) => right.source_block - left.source_block)[0];
}

export function LiveDemo({
  loadSnapshot = loadPublicSnapshot,
}: {
  loadSnapshot?: () => Promise<DemoSnapshot>;
}) {
  const [stageId, setStageId] = useState<DemoStageId>(initialStage);
  const [selectedScenario, setSelectedScenario] =
    useState<DemoScenarioId>("happy");
  const [playbackScenario, setPlaybackScenario] =
    useState<DemoPlaybackScenario>("happy");
  const [speed, setSpeed] = useState<DemoSpeed>("normal");
  const [paused, setPaused] = useState(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  const [loop, setLoop] = useState(1);
  const [snapshot, setSnapshot] = useState<DemoSnapshot>();
  const [refreshing, setRefreshing] = useState(false);
  const [events, setEvents] = useState<DemoEvent[]>([]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const next = await loadSnapshot();
    setSnapshot(next);
    setRefreshing(false);
  }, [loadSnapshot]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const stage = projectDemoStage(playbackScenario, stageId);
    setEvents((current) =>
      appendDemoEvent(current, {
        id: `${loop}-${playbackScenario}-${stage.id}`,
        stage: stage.id,
        title: stage.label,
        detail: stage.action,
        timestamp: Date.now(),
        tone: stage.tone,
      }),
    );
    if (paused) return;
    const timer = window.setTimeout(() => {
      const next = nextDemoStage(stageId);
      if (next === initialStage) {
        setLoop((current) => current + 1);
        if (selectedScenario === "auto") {
          setPlaybackScenario((current) => nextDemoScenario(current));
        }
        void refresh();
      }
      setStageId(next);
    }, stageDuration(speed));
    return () => window.clearTimeout(timer);
  }, [loop, paused, playbackScenario, refresh, selectedScenario, speed, stageId]);

  const stage = useMemo(
    () => projectDemoStage(playbackScenario, stageId),
    [playbackScenario, stageId],
  );
  const scenarioLabel = demoScenarios.find(
    (candidate) => candidate.id === playbackScenario,
  )!.label;
  const handleScenarioChange = (scenario: DemoScenarioId) => {
    setSelectedScenario(scenario);
    setPlaybackScenario(scenario === "auto" ? "happy" : scenario);
    setStageId(initialStage);
    setLoop((current) => current + 1);
  };
  const evidence = useMemo(() => {
    if (!snapshot) return "Synchronizing public Release 3A projections...";
    const dispute = disputeForScenario(snapshot.disputes, playbackScenario);
    if (dispute) {
      const outcome =
        playbackScenario === "dispute-timeout"
          ? "Timed out without ruling"
          : `Ruling ${dispute.ruling_hash}`;
      return `Job ${dispute.job_id} | Evidence ${dispute.evidence_uri} | ${outcome} | Allocation ${disputeAllocations[playbackScenario]}`;
    }
    if (playbackScenario === "security") {
      if (stageId === "identity") return "Simulated inactive agent policy check";
      if (stageId === "x402") return "Simulated expired nonce and replay guard";
      if (stageId === "escrow") return "Simulated allowance and module validation";
      if (stageId === "walrus") return "Simulated commitment mismatch";
      if (stageId === "settlement") return "Simulated verifier rejection";
      return "Simulated duplicate receipt contribution";
    }
    if (playbackScenario === "recovery") {
      return `Simulated retry using live snapshot refreshed at ${new Date(
        snapshot.refreshedAt,
      ).toLocaleTimeString()}`;
    }
    if (stageId === "identity") {
      return `${snapshot.activeAgents} active agent profile(s) indexed`;
    }
    if (stageId === "reputation") {
      return `${snapshot.completedJobs} finalized job(s), ${snapshot.verifiedJobs} verified`;
    }
    if (stageId === "walrus") return "Walrus Testnet publisher and aggregator configured";
    if (stageId === "x402") return `${RELEASE2_GATEWAY_URL}/v1/x402/challenge`;
    if (stageId === "escrow") return "Pharos Atlantic chain 688689";
    return `${snapshot.completedJobs} canonical receipt contribution(s)`;
  }, [playbackScenario, snapshot, stageId]);
  const evidenceHref = useMemo(() => {
    if (!snapshot) return undefined;
    const dispute = disputeForScenario(snapshot.disputes, playbackScenario);
    return dispute
      ? `${RELEASE2_GATEWAY_URL}/v1/disputes/${dispute.job_id}`
      : undefined;
  }, [playbackScenario, snapshot]);
  const dependencies =
    playbackScenario === "recovery"
      ? {
          atlantic: "degraded" as const,
          worker: "degraded" as const,
          indexer: "degraded" as const,
          walrus: "degraded" as const,
        }
      : snapshot?.dependencies ?? {
          atlantic: "online" as const,
          worker: "online" as const,
          indexer: "online" as const,
          walrus: "online" as const,
        };
  const degraded = Object.values(dependencies).some(
    (state) => state === "degraded",
  );

  return (
    <main
      className={`live-demo tone-${stage.color}`}
      data-scenario={playbackScenario}
      data-stage={stageId}
    >
      <section className="demo-command-bar">
        <div className="demo-command-copy">
          <span className="demo-kicker">Autonomous protocol walkthrough</span>
          <h1>Watch the full escrow network operate.</h1>
          <p>
            Live Release 3A reads are combined with a gas-free narrated loop. No wallet
            connection is required.
          </p>
        </div>
        <DemoControls
          paused={paused}
          scenario={selectedScenario}
          speed={speed}
          onPausedChange={setPaused}
          onScenarioChange={handleScenarioChange}
          onSpeedChange={setSpeed}
        />
      </section>

      <div className="demo-command-workspace">
        <aside className="demo-telemetry-rail">
          <section className="dependency-strip" aria-label="Network dependency status">
            {Object.entries(dependencies).map(([name, state]) => (
              <div className={`dependency is-${state}`} key={name}>
                <i />
                <span>{name === "atlantic" ? "Pharos Atlantic" : name}</span>
                <strong>{state}</strong>
              </div>
            ))}
            <button
              type="button"
              className="refresh-demo"
              aria-label="Refresh live data"
              onClick={() => void refresh()}
              disabled={refreshing}
            >
              <RefreshCw className={refreshing ? "spin" : ""} size={15} />
            </button>
          </section>

          <DemoMetrics
            snapshot={snapshot}
            loops={loop - 1}
            scenario={playbackScenario}
            stageId={stageId}
          />
        </aside>

        <section className="demo-cinematic-core" aria-label="Protocol execution canvas">
          <div className="canvas-coordinate canvas-coordinate-nw">ATL / 688689</div>
          <div className="canvas-coordinate canvas-coordinate-se">LOOP {String(loop).padStart(2, "0")}</div>

          {degraded ? (
            <div className="demo-warning">
              {playbackScenario === "recovery"
                ? "Simulated dependency degradation. Live metrics remain read-only while the walkthrough retries."
                : "A public dependency is degraded. The walkthrough continues and retries on the next loop."}
            </div>
          ) : null}

          <div className="protocol-canvas">
            <ProtocolFlow activeStage={stageId} paused={paused} />
            <aside className="demo-inspector-stack" aria-label="Live protocol inspector">
              <DemoStagePanel
                stage={stage}
                loop={loop}
                liveValue={evidence}
                liveHref={evidenceHref}
                scenarioLabel={scenarioLabel}
              />
              <DemoEventLog events={events} />
            </aside>
          </div>
        </section>
      </div>

      <div className="demo-lower-grid">
        <aside className="release2-links">
          <div>
            <span>Release 3A deployment</span>
            <strong>Verified public surfaces</strong>
          </div>
          <a href={`${RELEASE2_GATEWAY_URL}/v1/disputes`} target="_blank">
            Dispute index <ExternalLink size={13} />
          </a>
          <a href={`${RELEASE2_GATEWAY_URL}/v1/agents`} target="_blank">
            Agent index <ExternalLink size={13} />
          </a>
          <a href={`${RELEASE2_GATEWAY_URL}/v1/reputation`} target="_blank">
            Reputation index <ExternalLink size={13} />
          </a>
          <a
            href="https://atlantic.pharosscan.xyz/address/0xc20bd980139688894736d74d0E35975C8D6ae76E"
            target="_blank"
          >
            AgentRegistry <ExternalLink size={13} />
          </a>
          <a
            href="https://atlantic.pharosscan.xyz/address/0x7Fc3dB3E5D8dcB70281a6C6f4Fb885Bf462BfBAB"
            target="_blank"
          >
            ReputationRegistry <ExternalLink size={13} />
          </a>
        </aside>
      </div>
    </main>
  );
}
