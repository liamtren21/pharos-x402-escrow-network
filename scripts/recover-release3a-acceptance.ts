import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";

import {
  createPublicClient,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  parseEventLogs,
  type Address,
  type Hash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { multisigDisputeAbi } from "@pharos-escrow/sdk";
import {
  buildRelease3AAcceptanceScenarios,
  createRateLimitedFetch,
  parseRelease3ADeploymentManifest,
  pharosAtlantic,
  stringifyRelease3AAcceptanceReport,
} from "../packages/deployment/src/index.js";

try {
  loadEnvFile(".env.release3a.local");
} catch {
  loadEnvFile(".env");
}

const manifestPath =
  process.env.PHAROS_RELEASE3A_MANIFEST_PATH ?? "deployments/atlantic-release3a.json";
const outputPath =
  process.env.PHAROS_RELEASE3A_ACCEPTANCE_FILE ??
  "deployments/atlantic-release3a-acceptance.json";
const clientKey = process.env.PHAROS_RELEASE3A_CLIENT_PRIVATE_KEY as Hash | undefined;
const workerKey = process.env.PHAROS_RELEASE3A_WORKER_PRIVATE_KEY as Hash | undefined;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

if (!clientKey || !workerKey) {
  throw new Error("Release 3A client and worker private keys are required");
}

const manifest = parseRelease3ADeploymentManifest(
  JSON.parse(readFileSync(resolve(manifestPath), "utf8")),
);
const client = privateKeyToAccount(clientKey).address;
const worker = privateKeyToAccount(workerKey).address;
const publicClient = createPublicClient({
  chain: pharosAtlantic,
  transport: http(manifest.chain.rpcUrl, {
    fetchFn: createRateLimitedFetch(),
    retryCount: 8,
    retryDelay: 2_000,
  }),
});

const registryArtifact = JSON.parse(
  readFileSync(
    resolve(
      "packages/contracts/artifacts/contracts/core/JobRegistry.sol/JobRegistry.json",
    ),
    "utf8",
  ),
);
const managerArtifact = JSON.parse(
  readFileSync(
    resolve(
      "packages/contracts/artifacts/contracts/core/JobManager.sol/JobManager.json",
    ),
    "utf8",
  ),
);
const vaultArtifact = JSON.parse(
  readFileSync(
    resolve(
      "packages/contracts/artifacts/contracts/core/EscrowVault.sol/EscrowVault.json",
    ),
    "utf8",
  ),
);

const erc20Abi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "event",
    name: "Approval",
    inputs: [
      { name: "owner", type: "address", indexed: true },
      { name: "spender", type: "address", indexed: true },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
] as const;

async function getLogs(address: Address) {
  const latest = await publicClient.getBlockNumber();
  const logs = [];
  for (
    let fromBlock = BigInt(manifest.deploymentBlock);
    fromBlock <= latest;
    fromBlock += 1_000n
  ) {
    const toBlock =
      fromBlock + 999n > latest ? latest : fromBlock + 999n;
    logs.push(
      ...(await publicClient.getLogs({ address, fromBlock, toBlock })),
    );
  }
  return logs;
}

function settlementHash(settlement: {
  workerRecipient: Address;
  workerPayment: bigint;
  clientRecipient: Address;
  clientRefund: bigint;
  workerBondRecipient: Address;
  workerBondRefund: bigint;
  treasury: Address;
  treasuryFee: bigint;
}): Hash {
  return keccak256(
    encodeAbiParameters(
      [
        {
          type: "tuple",
          components: [
            { name: "workerRecipient", type: "address" },
            { name: "workerPayment", type: "uint256" },
            { name: "clientRecipient", type: "address" },
            { name: "clientRefund", type: "uint256" },
            { name: "workerBondRecipient", type: "address" },
            { name: "workerBondRefund", type: "uint256" },
            { name: "treasury", type: "address" },
            { name: "treasuryFee", type: "uint256" },
          ],
        },
      ] as const,
      [settlement],
    ),
  );
}

function expectedSettlementHash(
  scenario: ReturnType<typeof buildRelease3AAcceptanceScenarios>[number],
): Hash {
  const allocation = scenario.expectedAllocation;
  if (!scenario.ruling) {
    return settlementHash({
      workerRecipient: worker,
      workerPayment: 0n,
      clientRecipient: client,
      clientRefund: scenario.terms.paymentAmount + scenario.terms.clientBond,
      workerBondRecipient: worker,
      workerBondRefund: scenario.terms.workerBond,
      treasury: ZERO_ADDRESS,
      treasuryFee: 0n,
    });
  }

  const clientPayment =
    (scenario.terms.paymentAmount * BigInt(scenario.ruling.clientAwardBps)) /
    10_000n;
  const clientBondSlash =
    (scenario.terms.clientBond *
      BigInt(scenario.ruling.clientBondSlashBps)) /
    10_000n;
  const workerBondSlash =
    (scenario.terms.workerBond *
      BigInt(scenario.ruling.workerBondSlashBps)) /
    10_000n;
  return settlementHash({
    workerRecipient: worker,
    workerPayment:
      scenario.terms.paymentAmount -
      clientPayment -
      allocation.treasuryFee +
      clientBondSlash,
    clientRecipient: client,
    clientRefund:
      clientPayment +
      scenario.terms.clientBond -
      clientBondSlash +
      workerBondSlash,
    workerBondRecipient: worker,
    workerBondRefund: scenario.terms.workerBond - workerBondSlash,
    treasury: manifest.constructor.treasury,
    treasuryFee: allocation.treasuryFee,
  });
}

const [registryLogs, managerLogs, vaultLogs, tokenLogs] = await Promise.all([
  getLogs(manifest.core.registry),
  getLogs(manifest.core.manager),
  getLogs(manifest.core.vault),
  getLogs(manifest.tokens.mock),
]);
const registryEvents = parseEventLogs({
  abi: registryArtifact.abi,
  logs: registryLogs,
  strict: false,
});
const managerEvents = parseEventLogs({
  abi: managerArtifact.abi,
  logs: managerLogs,
  strict: false,
});
const vaultEvents = parseEventLogs({
  abi: vaultArtifact.abi,
  logs: vaultLogs,
  strict: false,
});
const approvalEvents = parseEventLogs({
  abi: erc20Abi,
  logs: tokenLogs,
  strict: false,
});

const allCreated = registryEvents
  .filter(
    (event) =>
      event.eventName === "JobCreated" &&
      getAddress(event.args.client as Address) === getAddress(client),
  )
  .sort((left, right) => Number(left.blockNumber - right.blockNumber));
if (allCreated.length < 4) {
  throw new Error(`Expected at least four Release 3A jobs, found ${allCreated.length}`);
}
const created = allCreated.slice(-4);

const firstJob = await publicClient.readContract({
  address: manifest.core.registry,
  abi: registryArtifact.abi,
  functionName: "getJob",
  args: [created[0].args.jobId],
});
const preparedAt = BigInt(firstJob.terms.workDeadline) - 86_400n;
const scenarios = buildRelease3AAcceptanceScenarios(manifest, preparedAt);

const scenarioReports = [];
for (let index = 0; index < scenarios.length; index += 1) {
  const scenario = scenarios[index];
  const jobId = created[index].args.jobId as Hash;
  const job = await publicClient.readContract({
    address: manifest.core.registry,
    abi: registryArtifact.abi,
    functionName: "getJob",
    args: [jobId],
  });
  if (Number(job.state) !== 7 || getAddress(job.worker) !== getAddress(worker)) {
    throw new Error(`Job ${jobId} is not fully prepared`);
  }
  const dispute = await publicClient.readContract({
    address: manifest.core.manager,
    abi: managerArtifact.abi,
    functionName: "getDispute",
    args: [jobId],
  });
  if (
    dispute.claimHash !== scenario.claimHash ||
    dispute.evidenceHash !== scenario.evidenceHash ||
    dispute.evidenceURI !== scenario.evidenceURI
  ) {
    throw new Error(`Scenario evidence mismatch for ${scenario.id}`);
  }

  const transactions: Record<string, Hash> = {
    createJob: created[index].transactionHash,
  };
  for (const event of registryEvents.filter(
    (candidate) => candidate.args?.jobId === jobId,
  )) {
    if (event.eventName === "WorkerAssigned") {
      transactions.assignDirect = event.transactionHash;
    }
    if (event.eventName === "JobStateChanged") {
      const next = Number(event.args.next);
      if (next === 3) transactions.fundJob = event.transactionHash;
      if (next === 4) transactions.startWork = event.transactionHash;
      if (next === 5) transactions.submitResult = event.transactionHash;
      if (next === 6) transactions.verifyResult = event.transactionHash;
      if (next === 7) transactions.openDispute = event.transactionHash;
    }
  }
  const workerLock = vaultEvents.find(
    (event) =>
      event.eventName === "WorkerBondLocked" && event.args?.jobId === jobId,
  );
  if (workerLock) transactions.acceptAssignment = workerLock.transactionHash;
  if (Object.keys(transactions).length !== 8) {
    throw new Error(`Incomplete lifecycle transaction set for ${scenario.id}`);
  }

  scenarioReports.push({
    ...scenario,
    jobId,
    resolutionDeadline: dispute.resolutionDeadline,
    timeoutEligibleAt:
      scenario.kind === "timeout" ? dispute.resolutionDeadline + 1n : null,
    transactions,
    expectedSettlementHash: expectedSettlementHash(scenario),
    status: "pending" as const,
    rulingCalldata: scenario.ruling
      ? encodeFunctionData({
          abi: multisigDisputeAbi,
          functionName: "submitRuling",
          args: [jobId, scenario.ruling],
        })
      : undefined,
  });
}

function approvalHash(owner: Address): Hash {
  const event = [...approvalEvents]
    .reverse()
    .find(
      (candidate) =>
        candidate.eventName === "Approval" &&
        getAddress(candidate.args.owner) === getAddress(owner) &&
        getAddress(candidate.args.spender) === getAddress(manifest.core.vault),
    );
  if (!event) throw new Error(`Missing vault approval for ${owner}`);
  return event.transactionHash;
}

const totalClientContribution = scenarios.reduce(
  (sum, scenario) =>
    sum + scenario.terms.paymentAmount + scenario.terms.clientBond,
  0n,
);
const totalWorkerContribution = scenarios.reduce(
  (sum, scenario) => sum + scenario.terms.workerBond,
  0n,
);
const currentClient = await publicClient.readContract({
  address: manifest.tokens.mock,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [client],
});
const currentWorker = await publicClient.readContract({
  address: manifest.tokens.mock,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [worker],
});
const currentTreasury = await publicClient.readContract({
  address: manifest.tokens.mock,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [manifest.constructor.treasury],
});
const currentVault = await publicClient.readContract({
  address: manifest.tokens.mock,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [manifest.core.vault],
});
const expectedDeltas = scenarios.reduce(
  (totals, scenario) => ({
    client: totals.client + scenario.expectedAllocation.clientDelta,
    worker: totals.worker + scenario.expectedAllocation.workerDelta,
    treasury: totals.treasury + scenario.expectedAllocation.treasuryDelta,
  }),
  { client: 0n, worker: 0n, treasury: 0n },
);
const starting = {
  client: currentClient + totalClientContribution,
  worker: currentWorker + totalWorkerContribution,
  treasury: currentTreasury,
  vault: currentVault - totalClientContribution - totalWorkerContribution,
};

const report = {
  mode: "prepare" as const,
  manifestPath,
  outputPath,
  chain: manifest.chain,
  arbitratorMode: "contract" as const,
  preparedAtBlockTimestamp: preparedAt.toString(),
  wallets: {
    client,
    worker,
    treasury: manifest.constructor.treasury,
    arbitrator: manifest.constructor.arbitrator,
  },
  approvals: {
    client: approvalHash(client),
    worker: approvalHash(worker),
  },
  balances: {
    starting: Object.fromEntries(
      Object.entries(starting).map(([key, value]) => [key, value.toString()]),
    ),
    expectedFinal: {
      client: (
        starting.client - totalClientContribution + expectedDeltas.client
      ).toString(),
      worker: (
        starting.worker - totalWorkerContribution + expectedDeltas.worker
      ).toString(),
      treasury: (starting.treasury + expectedDeltas.treasury).toString(),
      vault: starting.vault.toString(),
    },
  },
  token: manifest.tokens.mock,
  scenarios: scenarioReports,
};

void managerEvents;
writeFileSync(resolve(outputPath), stringifyRelease3AAcceptanceReport(report));
console.log(`Recovered Release 3A acceptance report: ${outputPath}`);
