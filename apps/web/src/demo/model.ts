export type DemoStageId =
  | "identity"
  | "x402"
  | "escrow"
  | "walrus"
  | "settlement"
  | "reputation";

export type DemoSpeed = "slow" | "normal" | "fast";
export type DemoTone = "info" | "success" | "warning";
export type DemoScenarioId =
  | "happy"
  | "dispute-worker-win"
  | "dispute-client-win"
  | "dispute-split"
  | "dispute-timeout"
  | "security"
  | "recovery"
  | "auto";
export type DemoPlaybackScenario = Exclude<DemoScenarioId, "auto">;

export interface DemoStage {
  id: DemoStageId;
  label: string;
  system: string;
  action: string;
  result: string;
  color: string;
}

export interface DemoEvent {
  id: string;
  stage: DemoStageId;
  title: string;
  detail: string;
  timestamp: number;
  tone: DemoTone;
}

export interface DemoScenario {
  id: DemoScenarioId;
  label: string;
}

export interface ProjectedDemoStage extends DemoStage {
  tone: DemoTone;
  simulated: boolean;
}

export const demoScenarios: readonly DemoScenario[] = [
  { id: "happy", label: "Happy Path" },
  { id: "dispute-worker-win", label: "Dispute / Worker Win" },
  { id: "dispute-client-win", label: "Dispute / Client Win" },
  { id: "dispute-split", label: "Dispute / 60-40 Split" },
  { id: "dispute-timeout", label: "Dispute / Timeout" },
  { id: "security", label: "Security / Rejection" },
  { id: "recovery", label: "Recovery / Degraded" },
  { id: "auto", label: "Auto Rotate" },
] as const;

export const demoStages: readonly DemoStage[] = [
  {
    id: "identity",
    label: "Agent identity",
    system: "AgentRegistry",
    action: "Resolve operator, endpoint, and capabilities",
    result: "Identity profile is active on Pharos Atlantic",
    color: "cyan",
  },
  {
    id: "x402",
    label: "x402 negotiation",
    system: "Cloudflare Gateway",
    action: "Bind resource, terms, chain, expiry, and nonce",
    result: "Single-use HTTP 402 authorization is issued",
    color: "blue",
  },
  {
    id: "escrow",
    label: "Escrow funding",
    system: "JobManager + Vault",
    action: "Freeze terms, worker, modules, payment, and bonds",
    result: "Funds are locked under canonical job terms",
    color: "violet",
  },
  {
    id: "walrus",
    label: "Encrypted artifact",
    system: "Walrus Testnet",
    action: "Encrypt with AES-256-GCM and publish ciphertext",
    result: "Content-addressed artifact commitment is available",
    color: "amber",
  },
  {
    id: "settlement",
    label: "Verify and settle",
    system: "Verifier + ReceiptRegistry",
    action: "Verify the result and release exact allocations",
    result: "Deterministic terminal receipt is recorded",
    color: "coral",
  },
  {
    id: "reputation",
    label: "Reputation update",
    system: "ReputationRegistry",
    action: "Consume the finalized receipt exactly once",
    result: "Agent metrics become publicly queryable",
    color: "green",
  },
] as const;

const stageDurations: Record<DemoSpeed, number> = {
  slow: 12_000,
  normal: 7_500,
  fast: 4_000,
};

const scenarioOverrides: Record<
  Exclude<DemoPlaybackScenario, "happy">,
  Record<DemoStageId, Pick<ProjectedDemoStage, "action" | "result" | "tone">>
> = {
  "dispute-worker-win": {
    identity: {
      action: "Resolve the client, worker, and arbitrator identities",
      result: "All dispute participants are active on Pharos Atlantic",
      tone: "success",
    },
    x402: {
      action: "Authorize the worker service request with frozen terms",
      result: "The x402 authorization is bound to the disputed job",
      tone: "success",
    },
    escrow: {
      action: "Lock payment plus client and worker bonds",
      result: "The complete liability is held by EscrowVault",
      tone: "success",
    },
    walrus: {
      action: "Commit the claim and latest Walrus evidence",
      result: "The indexed dispute preserves public evidence commitments",
      tone: "success",
    },
    settlement: {
      action: "Apply the multisig ruling and exact vault allocation",
      result: "The worker receives the full payment award",
      tone: "success",
    },
    reputation: {
      action: "Consume the terminal dispute receipt",
      result: "The verified worker settlement updates public reputation",
      tone: "success",
    },
  },
  "dispute-client-win": {
    identity: {
      action: "Resolve the client, worker, and arbitrator identities",
      result: "All dispute participants are active on Pharos Atlantic",
      tone: "success",
    },
    x402: {
      action: "Authorize the worker service request with frozen terms",
      result: "The x402 authorization is bound to the disputed job",
      tone: "success",
    },
    escrow: {
      action: "Lock payment plus client and worker bonds",
      result: "The complete liability is held by EscrowVault",
      tone: "success",
    },
    walrus: {
      action: "Commit the claim and latest Walrus evidence",
      result: "The indexed dispute preserves public evidence commitments",
      tone: "success",
    },
    settlement: {
      action: "Apply the multisig ruling and exact vault allocation",
      result: "The client receives the full payment award",
      tone: "warning",
    },
    reputation: {
      action: "Consume the terminal dispute receipt",
      result: "The disputed client refund remains publicly auditable",
      tone: "warning",
    },
  },
  "dispute-split": {
    identity: {
      action: "Resolve the client, worker, and arbitrator identities",
      result: "All dispute participants are active on Pharos Atlantic",
      tone: "success",
    },
    x402: {
      action: "Authorize the worker service request with frozen terms",
      result: "The x402 authorization is bound to the disputed job",
      tone: "success",
    },
    escrow: {
      action: "Lock payment plus client and worker bonds",
      result: "The complete liability is held by EscrowVault",
      tone: "success",
    },
    walrus: {
      action: "Commit the claim and latest Walrus evidence",
      result: "The indexed dispute preserves public evidence commitments",
      tone: "success",
    },
    settlement: {
      action: "Apply the multisig ruling, slashes, and protocol fee",
      result: "The 60/40 payment split reconciles every locked token",
      tone: "success",
    },
    reputation: {
      action: "Consume the terminal dispute receipt",
      result: "The split ruling remains publicly auditable",
      tone: "success",
    },
  },
  "dispute-timeout": {
    identity: {
      action: "Resolve the client and worker identities",
      result: "The job parties are active on Pharos Atlantic",
      tone: "success",
    },
    x402: {
      action: "Authorize the worker service request with frozen terms",
      result: "The x402 authorization is bound to the disputed job",
      tone: "success",
    },
    escrow: {
      action: "Lock payment plus client and worker bonds",
      result: "The complete liability is held by EscrowVault",
      tone: "success",
    },
    walrus: {
      action: "Commit the claim and latest Walrus evidence",
      result: "The indexed dispute preserves public evidence commitments",
      tone: "success",
    },
    settlement: {
      action: "Call permissionless timeout after the resolution deadline",
      result: "The dispute timeout refunds payment and returns both bonds",
      tone: "warning",
    },
    reputation: {
      action: "Read the canonical timeout receipt",
      result: "The refund is final without a ruling or protocol fee",
      tone: "warning",
    },
  },
  security: {
    identity: {
      action: "Resolve an inactive or unauthorized agent profile",
      result: "Inactive agent identity is rejected before negotiation",
      tone: "warning",
    },
    x402: {
      action: "Replay an expired single-use authorization nonce",
      result: "Expired or replayed x402 authorization is rejected",
      tone: "warning",
    },
    escrow: {
      action: "Submit terms with insufficient allowance or invalid modules",
      result: "Escrow funding is rejected before assets are locked",
      tone: "warning",
    },
    walrus: {
      action: "Compare ciphertext against an invalid artifact commitment",
      result: "Artifact integrity mismatch is rejected",
      tone: "warning",
    },
    settlement: {
      action: "Verify a result that does not satisfy the frozen terms",
      result: "Failed verification prevents settlement",
      tone: "warning",
    },
    reputation: {
      action: "Consume the same finalized receipt a second time",
      result: "Duplicate reputation contribution is rejected",
      tone: "warning",
    },
  },
  recovery: {
    identity: {
      action: "Read the last indexed profile while the indexer reconnects",
      result: "Cached identity remains visible during retry",
      tone: "warning",
    },
    x402: {
      action: "Retry challenge discovery after a gateway timeout",
      result: "Gateway retry restores x402 negotiation",
      tone: "warning",
    },
    escrow: {
      action: "Reconcile chain state after an RPC read timeout",
      result: "Canonical escrow state is recovered from Pharos Atlantic",
      tone: "warning",
    },
    walrus: {
      action: "Retry the publisher through the configured aggregator",
      result: "Walrus retry restores artifact availability",
      tone: "warning",
    },
    settlement: {
      action: "Replay receipt projection after indexer recovery",
      result: "Settlement projection catches up without duplication",
      tone: "warning",
    },
    reputation: {
      action: "Refresh public reputation after dependency recovery",
      result: "Reputation metrics converge to canonical receipts",
      tone: "success",
    },
  },
};

export function nextDemoStage(stage: DemoStageId): DemoStageId {
  const index = demoStages.findIndex((candidate) => candidate.id === stage);
  return demoStages[(index + 1) % demoStages.length].id;
}

export function stageDuration(speed: DemoSpeed): number {
  return stageDurations[speed];
}

export function projectDemoStage(
  scenario: DemoPlaybackScenario,
  stageId: DemoStageId,
): ProjectedDemoStage {
  const stage = demoStages.find((candidate) => candidate.id === stageId)!;
  if (scenario === "happy") {
    return { ...stage, tone: "success", simulated: false };
  }
  return {
    ...stage,
    ...scenarioOverrides[scenario][stageId],
    simulated: true,
  };
}

export function nextDemoScenario(
  scenario: DemoPlaybackScenario,
): DemoPlaybackScenario {
  if (scenario === "happy") return "dispute-worker-win";
  if (scenario === "dispute-worker-win") return "dispute-client-win";
  if (scenario === "dispute-client-win") return "dispute-split";
  if (scenario === "dispute-split") return "dispute-timeout";
  if (scenario === "dispute-timeout") return "security";
  if (scenario === "security") return "recovery";
  return "happy";
}

export function appendDemoEvent(
  events: readonly DemoEvent[],
  event: DemoEvent,
): DemoEvent[] {
  if (events.some((candidate) => candidate.id === event.id)) {
    return [...events];
  }
  return [event, ...events].slice(0, 8);
}
