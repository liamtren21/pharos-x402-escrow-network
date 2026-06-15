import {
  decodeEventLog,
  decodeFunctionResult,
  encodeFunctionData,
  parseAbi,
  parseAbiItem,
} from "viem";

import type { Env } from "./env.js";
import { supabaseHeaders } from "./storage.js";

const events = [
  parseAbiItem(
    "event AgentRegistered(bytes32 indexed agentId,address indexed operator,bytes32 metadataHash,bytes32 endpointHash,uint64 version)",
  ),
  parseAbiItem(
    "event AgentProfileUpdated(bytes32 indexed agentId,bytes32 metadataHash,bytes32 endpointHash,uint64 version)",
  ),
  parseAbiItem("event AgentActiveChanged(bytes32 indexed agentId,bool active,uint64 version)"),
  parseAbiItem(
    "event AgentCapabilitySet(bytes32 indexed agentId,bytes32 indexed capabilityHash,bool enabled)",
  ),
  parseAbiItem(
    "event AgentOperatorChanged(bytes32 indexed agentId,address indexed previousOperator,address indexed nextOperator,uint64 version)",
  ),
  parseAbiItem(
    "event ReputationContributionRecorded(bytes32 indexed jobId,bytes32 indexed receiptHash,address indexed agent,bool verified,bool disputed,uint256 valueSettled,uint64 responseSeconds)",
  ),
  parseAbiItem(
    "event DisputeOpened(bytes32 indexed jobId,address indexed openedBy,bytes32 indexed claimHash,bytes32 evidenceHash,string evidenceURI,uint64 resolutionDeadline)",
  ),
  parseAbiItem(
    "event DisputeEvidenceAdded(bytes32 indexed jobId,address indexed submittedBy,bytes32 indexed evidenceHash,string evidenceURI)",
  ),
  parseAbiItem(
    "event RulingSubmitted(bytes32 indexed jobId,bytes32 indexed rulingHash,uint16 clientAwardBps,uint16 workerAwardBps,uint16 clientBondSlashBps,uint16 workerBondSlashBps)",
  ),
  parseAbiItem(
    "event DisputeResolved(bytes32 indexed jobId,bytes32 indexed rulingHash,bytes32 indexed settlementHash)",
  ),
  parseAbiItem("event DisputeTimedOut(bytes32 indexed jobId,bytes32 indexed settlementHash)"),
] as const;

const reputationAbi = parseAbi([
  "function getReputation(address agent) view returns ((uint64 completedJobs,uint64 verifiedJobs,uint64 disputedJobs,uint256 totalValueSettled,uint256 cumulativeResponseSeconds))",
]);

interface RpcLog {
  address: `0x${string}`;
  blockNumber: `0x${string}`;
  transactionHash: `0x${string}`;
  transactionIndex?: `0x${string}`;
  logIndex: `0x${string}`;
  data: `0x${string}`;
  topics: [`0x${string}`, ...`0x${string}`[]];
}

interface Checkpoint {
  deployment_block: number;
  next_block: number;
  last_block_hash: string | null;
}

const rpc = async <T>(env: Env, method: string, params: unknown[]): Promise<T> => {
  const response = await fetch(env.PHAROS_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) throw new Error(`Pharos RPC failed: ${response.status}`);
  const payload = (await response.json()) as { result?: T; error?: { message: string } };
  if (payload.error || payload.result === undefined) {
    throw new Error(payload.error?.message ?? "Pharos RPC returned no result");
  }
  return payload.result;
};

const rest = async (
  env: Env,
  path: string,
  init: RequestInit = {},
  schema = "private",
): Promise<Response> => {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { ...supabaseHeaders(env, schema), ...init.headers },
  });
  if (!response.ok) throw new Error(`Supabase ${path} failed: ${response.status}`);
  return response;
};

const upsert = (env: Env, table: string, value: unknown, schema = "public") =>
  rest(
    env,
    `${table}?on_conflict=${
      table === "agent_capabilities" ? "agent_id,capability_hash" : "agent_id"
    }`,
    {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(value),
    },
    schema,
  );

const disputeEventId = (log: RpcLog) => `${log.transactionHash}:${Number(BigInt(log.logIndex))}`;

const requireTransactionIndex = (log: RpcLog): number => {
  if (log.transactionIndex === undefined || log.transactionIndex === null) {
    throw new Error(
      `RPC log ${log.transactionHash}:${log.logIndex} missing transactionIndex; cannot preserve chain order`,
    );
  }
  return Number(BigInt(log.transactionIndex));
};

const compareLogs = (left: RpcLog, right: RpcLog): number => {
  const leftBlock = Number(BigInt(left.blockNumber));
  const rightBlock = Number(BigInt(right.blockNumber));
  if (leftBlock !== rightBlock) return leftBlock - rightBlock;
  const leftTransactionIndex = requireTransactionIndex(left);
  const rightTransactionIndex = requireTransactionIndex(right);
  if (leftTransactionIndex !== rightTransactionIndex) {
    return leftTransactionIndex - rightTransactionIndex;
  }
  return Number(BigInt(left.logIndex)) - Number(BigInt(right.logIndex));
};

const patchDispute = (env: Env, jobId: string, value: Record<string, unknown>) =>
  rest(
    env,
    `disputes?job_id=eq.${jobId}`,
    {
      method: "PATCH",
      body: JSON.stringify(value),
    },
    "public",
  );

const patchAgent = (
  env: Env,
  agentId: string,
  value: Record<string, unknown>,
): Promise<Response> =>
  rest(env, `agents?agent_id=eq.${agentId}`, {
    method: "PATCH",
    body: JSON.stringify(value),
  }, "public");

const updateAggregate = async (env: Env, agent: `0x${string}`, blockNumber: number) => {
  const call = encodeFunctionData({
    abi: reputationAbi,
    functionName: "getReputation",
    args: [agent],
  });
  const result = await rpc<`0x${string}`>(env, "eth_call", [
    { to: env.REPUTATION_REGISTRY_ADDRESS, data: call },
    "latest",
  ]);
  const score = decodeFunctionResult({
    abi: reputationAbi,
    functionName: "getReputation",
    data: result,
  });
  await rest(
    env,
    "reputation_aggregates?on_conflict=agent_address",
    {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        agent_address: agent,
        completed_jobs: score.completedJobs.toString(),
        verified_jobs: score.verifiedJobs.toString(),
        disputed_jobs: score.disputedJobs.toString(),
        total_value_settled: score.totalValueSettled.toString(),
        cumulative_response_seconds: score.cumulativeResponseSeconds.toString(),
        source_block: blockNumber,
      }),
    },
    "public",
  );
};

const projectLog = async (env: Env, log: RpcLog): Promise<void> => {
  let decoded;
  try {
    decoded = decodeEventLog({ abi: events, data: log.data, topics: log.topics });
  } catch {
    return;
  }
  const args = decoded.args as Record<string, unknown>;
  const block = Number(BigInt(log.blockNumber));
  const source = {
    source_block: block,
    source_tx: log.transactionHash,
    source_log_index: Number(BigInt(log.logIndex)),
  };

  if (decoded.eventName === "AgentRegistered") {
    await upsert(env, "agents", {
      agent_id: args.agentId,
      operator_address: args.operator,
      metadata_hash: args.metadataHash,
      endpoint_hash: args.endpointHash,
      active: true,
      version: String(args.version),
      ...source,
    });
  } else if (decoded.eventName === "AgentProfileUpdated") {
    await patchAgent(env, String(args.agentId), {
      metadata_hash: args.metadataHash,
      endpoint_hash: args.endpointHash,
      version: String(args.version),
      ...source,
    });
  } else if (decoded.eventName === "AgentActiveChanged") {
    await patchAgent(env, String(args.agentId), {
      active: args.active,
      version: String(args.version),
      ...source,
    });
  } else if (decoded.eventName === "AgentOperatorChanged") {
    await patchAgent(env, String(args.agentId), {
      operator_address: args.nextOperator,
      version: String(args.version),
      ...source,
    });
  } else if (decoded.eventName === "AgentCapabilitySet") {
    await upsert(env, "agent_capabilities", {
      agent_id: args.agentId,
      capability_hash: args.capabilityHash,
      enabled: args.enabled,
      ...source,
    });
  } else if (decoded.eventName === "ReputationContributionRecorded") {
    await rest(
      env,
      "reputation_contributions?on_conflict=receipt_hash",
      {
        method: "POST",
        headers: { prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          receipt_hash: args.receiptHash,
          job_id: args.jobId,
          agent_address: args.agent,
          verified: args.verified,
          disputed: args.disputed,
          value_settled: String(args.valueSettled),
          response_seconds: String(args.responseSeconds),
          block_number: block,
          tx_hash: log.transactionHash,
          log_index: Number(BigInt(log.logIndex)),
        }),
      },
      "public",
    );
    await updateAggregate(env, args.agent as `0x${string}`, block);
  } else if (decoded.eventName === "DisputeOpened") {
    await rest(
      env,
      "disputes?on_conflict=job_id",
      {
        method: "POST",
        headers: { prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          job_id: args.jobId,
          opened_by: args.openedBy,
          claim_hash: args.claimHash,
          evidence_hash: args.evidenceHash,
          evidence_uri: args.evidenceURI,
          resolution_deadline: Number(args.resolutionDeadline),
          status: "open",
          source_block: block,
          transaction_hash: log.transactionHash,
        }),
      },
      "public",
    );
  } else if (decoded.eventName === "DisputeEvidenceAdded") {
    await rest(
      env,
      "dispute_evidence?on_conflict=event_id",
      {
        method: "POST",
        headers: { prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          event_id: disputeEventId(log),
          job_id: args.jobId,
          submitted_by: args.submittedBy,
          evidence_hash: args.evidenceHash,
          evidence_uri: args.evidenceURI,
          source_block: block,
          transaction_hash: log.transactionHash,
        }),
      },
      "public",
    );
    await patchDispute(env, String(args.jobId), {
      evidence_hash: args.evidenceHash,
      evidence_uri: args.evidenceURI,
      source_block: block,
      transaction_hash: log.transactionHash,
    });
  } else if (decoded.eventName === "RulingSubmitted") {
    await rest(
      env,
      "dispute_rulings?on_conflict=job_id",
      {
        method: "POST",
        headers: { prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          job_id: args.jobId,
          ruling_hash: args.rulingHash,
          client_award_bps: Number(args.clientAwardBps),
          worker_award_bps: Number(args.workerAwardBps),
          client_bond_slash_bps: Number(args.clientBondSlashBps),
          worker_bond_slash_bps: Number(args.workerBondSlashBps),
          source_block: block,
          transaction_hash: log.transactionHash,
        }),
      },
      "public",
    );
  } else if (decoded.eventName === "DisputeResolved") {
    await patchDispute(env, String(args.jobId), {
      status: "resolved",
      ruling_hash: args.rulingHash,
      settlement_hash: args.settlementHash,
      source_block: block,
      transaction_hash: log.transactionHash,
    });
  } else if (decoded.eventName === "DisputeTimedOut") {
    await patchDispute(env, String(args.jobId), {
      status: "timed_out",
      settlement_hash: args.settlementHash,
      source_block: block,
      transaction_hash: log.transactionHash,
    });
  }
};

async function indexStream(
  env: Env,
  indexerName: "release2" | "release3a",
  deploymentBlock: number,
  addresses: string[],
): Promise<void> {
  const checkpointResponse = await rest(
    env,
    `indexer_checkpoints?indexer_name=eq.${indexerName}&select=*`,
  );
  const [checkpoint] = (await checkpointResponse.json()) as Checkpoint[];
  const head = Number(BigInt(await rpc<`0x${string}`>(env, "eth_blockNumber", [])));
  let fromBlock = checkpoint?.next_block ?? deploymentBlock;
  if (checkpoint?.last_block_hash && fromBlock <= head) {
    const firstBlock = await rpc<{ parentHash: string }>(env, "eth_getBlockByNumber", [
      `0x${fromBlock.toString(16)}`,
      false,
    ]);
    if (firstBlock.parentHash.toLowerCase() !== checkpoint.last_block_hash.toLowerCase()) {
      await rest(env, "rpc/rewind_projection", {
        method: "POST",
        body: JSON.stringify({ p_from_block: fromBlock }),
      });
      fromBlock = deploymentBlock;
    }
  }
  if (fromBlock > head) return;
  const toBlock = Math.min(head, fromBlock + Number(env.INDEXER_MAX_BLOCKS) - 1);
  const logs = await rpc<RpcLog[]>(env, "eth_getLogs", [
    {
      address: [
        ...addresses,
      ],
      fromBlock: `0x${fromBlock.toString(16)}`,
      toBlock: `0x${toBlock.toString(16)}`,
    },
  ]);
  logs.sort(compareLogs);
  for (const log of logs) await projectLog(env, log);

  const block = await rpc<{ hash: string; parentHash: string }>(env, "eth_getBlockByNumber", [
    `0x${toBlock.toString(16)}`,
    false,
  ]);
  await rest(
    env,
    "indexer_checkpoints?on_conflict=indexer_name",
    {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        indexer_name: indexerName,
        deployment_block: deploymentBlock,
        next_block: toBlock + 1,
        last_block_hash: block.hash,
      }),
    },
  );
  await rest(
    env,
    "indexed_blocks?on_conflict=block_number",
    {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        block_number: toBlock,
        block_hash: block.hash,
        parent_hash: block.parentHash,
      }),
    },
  );
}

export async function scheduledIndex(env: Env): Promise<void> {
  await indexStream(env, "release2", Number(env.RELEASE2_DEPLOYMENT_BLOCK), [
    env.AGENT_REGISTRY_ADDRESS,
    env.REPUTATION_REGISTRY_ADDRESS,
  ]);
  await indexStream(env, "release3a", Number(env.RELEASE3A_DEPLOYMENT_BLOCK), [
    env.JOB_MANAGER_ADDRESS,
    env.MULTISIG_DISPUTE_ADDRESS,
  ]);
}
