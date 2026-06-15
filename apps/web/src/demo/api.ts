export const RELEASE2_GATEWAY_URL =
  import.meta.env.VITE_RELEASE2_GATEWAY_URL ||
  "https://pharos-x402-gateway.maixuancanh-pharos.workers.dev";

export type DependencyState = "online" | "degraded";

export interface DemoAgent {
  agent_id: string;
  operator_address: string;
  active: boolean;
  version: number;
}

export interface DemoReputation {
  agent_address: string;
  completed_jobs: number;
  verified_jobs: number;
  total_value_settled: string;
}

export interface DemoDispute {
  job_id: string;
  claim_hash: string;
  evidence_hash: string;
  evidence_uri: string;
  status: "open" | "resolved" | "timed_out";
  ruling_hash: string | null;
  settlement_hash: string | null;
  source_block: number;
}

export interface DemoSnapshot {
  dependencies: {
    atlantic: DependencyState;
    worker: DependencyState;
    indexer: DependencyState;
    walrus: DependencyState;
  };
  activeAgents: number;
  completedJobs: number;
  verifiedJobs: number;
  settledValue: bigint;
  agents: readonly DemoAgent[];
  reputation: readonly DemoReputation[];
  disputes: readonly DemoDispute[];
  refreshedAt: number;
}

async function readJson<T>(
  request: typeof fetch,
  url: string,
): Promise<{ ok: boolean; value: T | undefined }> {
  try {
    const response = await request(url, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return { ok: false, value: undefined };
    return { ok: true, value: (await response.json()) as T };
  } catch {
    return { ok: false, value: undefined };
  }
}

export async function loadDemoSnapshot(
  gatewayUrl = RELEASE2_GATEWAY_URL,
  request: typeof fetch = fetch,
): Promise<DemoSnapshot> {
  const base = gatewayUrl.replace(/\/$/, "");
  const [health, agentsResult, reputationResult, disputesResult] = await Promise.all([
    readJson<{ ok: boolean; chainId: number; release: number | "3A" }>(
      request,
      `${base}/v1/health`,
    ),
    readJson<DemoAgent[]>(request, `${base}/v1/agents`),
    readJson<DemoReputation[]>(request, `${base}/v1/reputation`),
    readJson<DemoDispute[]>(request, `${base}/v1/disputes`),
  ]);
  const agents = agentsResult.value ?? [];
  const reputation = reputationResult.value ?? [];
  const disputes = disputesResult.value ?? [];

  return {
    dependencies: {
      atlantic: health.ok && health.value?.chainId === 688689 ? "online" : "degraded",
      worker: health.ok && health.value?.ok ? "online" : "degraded",
      indexer:
        agentsResult.ok && reputationResult.ok && disputesResult.ok
          ? "online"
          : "degraded",
      walrus: health.ok ? "online" : "degraded",
    },
    activeAgents: agents.filter((agent) => agent.active).length,
    completedJobs: reputation.reduce(
      (sum, score) => sum + Number(score.completed_jobs),
      0,
    ),
    verifiedJobs: reputation.reduce(
      (sum, score) => sum + Number(score.verified_jobs),
      0,
    ),
    settledValue: reputation.reduce(
      (sum, score) => sum + BigInt(score.total_value_settled),
      0n,
    ),
    agents,
    reputation,
    disputes,
    refreshedAt: Date.now(),
  };
}
