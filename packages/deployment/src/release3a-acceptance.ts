import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  parseEventLogs,
  parseUnits,
  toBytes,
  type Address,
  type Hash,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

import {
  hashSettlementReceipt,
  type JobTerms,
  type SettlementReceipt,
} from "@pharos-escrow/protocol";
import {
  managerAbi,
  multisigDisputeAbi,
  receiptAbi,
  registryAbi,
} from "@pharos-escrow/sdk";

import { getPharosAtlanticConfig, pharosAtlantic } from "./atlantic.js";
import {
  parseRelease3ADeploymentManifest,
  resolveRelease3AManifestPath,
  type Release3ADeploymentManifest,
} from "./manifest.js";
import { writeFileAtomic } from "./publishing.js";
import { createRateLimitedFetch } from "./rpc.js";

export const DEFAULT_RELEASE3A_ACCEPTANCE_OUTPUT_PATH =
  "deployments/atlantic-release3a-acceptance.json";

const BPS_DENOMINATOR = 10_000n;
const FLAT_FEE_BPS = 100n;
const DEFAULT_PAYMENT_AMOUNT = parseUnits("1000", 18);
const DEFAULT_CLIENT_BOND = parseUnits("50", 18);
const DEFAULT_WORKER_BOND = parseUnits("25", 18);
const DEFAULT_WORK_DEADLINE_SECONDS = 86_400n;
const DEFAULT_CHALLENGE_DEADLINE_SECONDS = 3_600n;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;
type RuntimeJobTerms = Omit<JobTerms, "workDeadline" | "challengeDeadlineSeconds"> & {
  workDeadline: number | bigint;
  challengeDeadlineSeconds: number | bigint;
};

const erc20Abi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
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

const safeAcceptancePathSchema = /^deployments\/[A-Za-z0-9._-]+\.json$/;
const secretLikeName = /(private|secret|key)/i;
const txHashSchema = /^0x[0-9a-fA-F]{64}$/;

export type Release3AAcceptanceDeploymentManifest = Release3ADeploymentManifest;
export type Release3AAcceptanceMode = "prepare" | "verify";
export type Release3AAcceptanceArbitratorMode = "contract" | "eoa";

export interface Release3AAcceptanceCli {
  mode: Release3AAcceptanceMode;
  manifestPath: string;
  outputPath: string;
  arbitratorMode: Release3AAcceptanceArbitratorMode;
}

export interface Release3AAcceptanceSettlementRuling {
  clientAwardBps: number;
  workerAwardBps: number;
  clientBondSlashBps: number;
  workerBondSlashBps: number;
  rulingHash: Hash;
}

export interface Release3AAcceptanceScenarioTemplate {
  id: "worker-100" | "client-100" | "split-6000-4000" | "timeout";
  title: string;
  opener: "client" | "worker";
  kind: "settle" | "timeout";
  claimHash: Hash;
  evidenceHash: Hash;
  evidenceURI: string;
  proof: Hex;
  proofHash: Hash;
  resultHash: Hash;
  ruling: Release3AAcceptanceSettlementRuling | null;
  rulingHash: Hash | null;
  timeoutEligibleAt: bigint | null;
  terms: JobTerms;
  expectedAllocation: {
    clientDelta: bigint;
    workerDelta: bigint;
    treasuryDelta: bigint;
    treasuryFee: bigint;
  };
}

export interface Release3AAcceptanceScenarioRuntime extends Release3AAcceptanceScenarioTemplate {
  jobId: Hash;
  resolutionDeadline: bigint;
  transactions: Record<string, Hash>;
  expectedSettlementHash: Hash;
}

export interface Release3AAcceptanceReport {
  mode: Release3AAcceptanceMode;
  manifestPath: string;
  outputPath: string;
  chain: Release3ADeploymentManifest["chain"];
  arbitratorMode: Release3AAcceptanceArbitratorMode;
  preparedAtBlockTimestamp?: string;
  wallets: {
    client: Address;
    worker: Address;
    treasury: Address;
    arbitrator: Address;
  };
  approvals: {
    client: Hash | null;
    worker: Hash | null;
  };
  balances: {
    starting: Record<"client" | "worker" | "treasury" | "vault", string>;
    expectedFinal: Record<"client" | "worker" | "treasury" | "vault", string>;
  };
  token: Address;
  scenarios: Array<
    | (Release3AAcceptanceScenarioRuntime & {
        status: "pending" | "passed";
        rulingCalldata?: Hex;
        receipt?: {
          receiptHash: Hash;
          settlementHash: Hash;
          terminalState: number;
          clientBond: string;
          workerBond: string;
          paymentAmount: string;
          treasuryFee: string;
          resultHash: Hash;
          evidenceHash: Hash;
          disputeClaimHash: Hash;
          disputeEvidenceHash: Hash;
          rulingHash: Hash;
          timestamp: string;
        };
      })
  >;
}

type WalletLike = RuntimeWallet;

type RuntimeReceipt = {
  logs: any[];
};

type RuntimePublicClient = {
  getChainId(): Promise<number>;
  getBlock(): Promise<{ timestamp: bigint }>;
  getCode(params: { address: Address }): Promise<Hex | undefined>;
  waitForTransactionReceipt(params: { hash: Hash }): Promise<RuntimeReceipt>;
  getTransactionReceipt(params: { hash: Hash }): Promise<{
    status: "success" | "reverted";
    to: Address | null;
    logs: any[];
  }>;
  readContract(params: {
    address: Address;
    abi: readonly unknown[];
    functionName: string;
    args: readonly unknown[];
  }): Promise<any>;
};

type RuntimeWallet = {
  account?: any;
  chain?: any;
  signTypedData?(params: any): Promise<Hash>;
  writeContract(params: any): Promise<Hash>;
};

interface Release3AAcceptanceRuntimeParams {
  manifest: Release3AAcceptanceDeploymentManifest;
  manifestPath: string;
  outputPath: string;
  mode: Release3AAcceptanceMode;
  arbitratorMode: Release3AAcceptanceArbitratorMode;
  publicClient: RuntimePublicClient;
  clientWallet: RuntimeWallet;
  workerWallet: RuntimeWallet;
  writeReport?: (outputPath: string, serializedReport: string) => void | Promise<void>;
}

interface Release3AAcceptanceVerifyRuntimeParams extends Release3AAcceptanceRuntimeParams {
  report: Release3AAcceptanceReport;
}

export interface Release3AAcceptanceScenarioStatusInput {
  mode: Release3AAcceptanceMode;
  kind: "settle" | "timeout";
  requiredTransactionHashes: Partial<Record<
    | "createJob"
    | "assignDirect"
    | "fundJob"
    | "acceptAssignment"
    | "startWork"
    | "submitResult"
    | "verifyResult"
    | "openDispute"
    | "submitRuling"
    | "resolveDispute"
    | "timeoutDispute",
    Hash
  >>;
  expectedReceiptHash: Hash;
  actualReceiptHash?: Hash;
  actualRulingHash?: Hash;
  timeoutEligible?: boolean;
}

export function resolveRelease3AAcceptanceOutputPath(value?: string): string {
  const outputPath = value ?? DEFAULT_RELEASE3A_ACCEPTANCE_OUTPUT_PATH;
  if (!safeAcceptancePathSchema.test(outputPath)) {
    throw new Error("Expected a relative deployments/*.json acceptance output path");
  }
  return outputPath;
}

export function parseRelease3AAcceptanceCli(argv: readonly string[]): Release3AAcceptanceCli {
  let mode: Release3AAcceptanceMode | undefined;
  let arbitratorMode: Release3AAcceptanceArbitratorMode = "contract";

  for (const token of argv) {
    switch (token) {
      case "--prepare":
        if (mode && mode !== "prepare") throw new Error("Choose either --prepare or --verify");
        mode = "prepare";
        break;
      case "--verify":
        if (mode && mode !== "verify") throw new Error("Choose either --prepare or --verify");
        mode = "verify";
        break;
      case "--arbitrator-eoa":
        arbitratorMode = "eoa";
        break;
      case "--arbitrator-contract":
        arbitratorMode = "contract";
        break;
      default:
        throw new Error(`Unknown acceptance argument: ${token}`);
    }
  }

  return {
    mode: mode ?? "prepare",
    arbitratorMode,
    manifestPath: resolveRelease3AManifestPath(undefined),
    outputPath: resolveRelease3AAcceptanceOutputPath(undefined),
  };
}

function parseHexPrivateKey(name: string, value: string | undefined): Hash {
  if (!value || !/^0x[0-9a-fA-F]{64}$/.test(value) || value === "0x" + "0".repeat(64)) {
    throw new Error(`${name} must be a 32-byte hex private key`);
  }
  return value as Hash;
}

function toStringBigints(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map((item) => toStringBigints(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, child]) => [
        key,
        toStringBigints(child),
      ]),
    );
  }
  return value;
}

function rejectSecretLikeProperties(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) rejectSecretLikeProperties(item);
    return;
  }
  if (value === null || typeof value !== "object") return;

  for (const [name, child] of Object.entries(value)) {
    if (secretLikeName.test(name)) {
      throw new Error(`Acceptance report contains secret-like property name: ${name}`);
    }
    rejectSecretLikeProperties(child);
  }
}

export function stringifyRelease3AAcceptanceReport(value: unknown): string {
  const normalized = toStringBigints(value);
  rejectSecretLikeProperties(normalized);
  return `${JSON.stringify(normalized, null, 2)}\n`;
}

function hashScenarioPart(seed: string, scenarioId: string, part: string): Hash {
  return keccak256(toBytes(`release3a-atlantic:${seed}:${scenarioId}:${part}`));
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
          name: "settlement",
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

function allocateSettlement(params: {
  paymentAmount: bigint;
  clientBond: bigint;
  workerBond: bigint;
  ruling?: Release3AAcceptanceSettlementRuling | null;
}): {
  clientDelta: bigint;
  workerDelta: bigint;
  treasuryDelta: bigint;
  treasuryFee: bigint;
} {
  if (!params.ruling) {
    const clientDelta = params.paymentAmount + params.clientBond;
    const workerDelta = params.workerBond;
    return { clientDelta, workerDelta, treasuryDelta: 0n, treasuryFee: 0n };
  }

  const clientPayment =
    (params.paymentAmount * BigInt(params.ruling.clientAwardBps)) / BPS_DENOMINATOR;
  const workerPaymentGross = params.paymentAmount - clientPayment;
  const clientBondSlash =
    (params.clientBond * BigInt(params.ruling.clientBondSlashBps)) / BPS_DENOMINATOR;
  const workerBondSlash =
    (params.workerBond * BigInt(params.ruling.workerBondSlashBps)) / BPS_DENOMINATOR;
  const treasuryFee = (workerPaymentGross * FLAT_FEE_BPS) / BPS_DENOMINATOR;

  if (treasuryFee > workerPaymentGross) {
    throw new Error("Acceptance allocation exceeds the worker payment");
  }

  const clientDelta = clientPayment + params.clientBond - clientBondSlash + workerBondSlash;
  const workerDelta =
    workerPaymentGross - treasuryFee + clientBondSlash + params.workerBond - workerBondSlash;
  const treasuryDelta = treasuryFee;

  if (clientDelta + workerDelta + treasuryDelta !== params.paymentAmount + params.clientBond + params.workerBond) {
    throw new Error("Acceptance allocation does not balance");
  }

  return { clientDelta, workerDelta, treasuryDelta, treasuryFee };
}

export function calculateRelease3AAcceptanceAllocation(params: {
  paymentAmount: bigint;
  clientBond: bigint;
  workerBond: bigint;
  ruling?: Release3AAcceptanceSettlementRuling | null;
}): { clientDelta: bigint; workerDelta: bigint; treasuryDelta: bigint; treasuryFee: bigint } {
  return allocateSettlement(params);
}

function buildCanonicalTerms(params: {
  manifest: Release3ADeploymentManifest;
  scenarioId: string;
  blockTimestamp: bigint;
}): JobTerms {
  return {
    schema: "pharos.escrow.job.v1",
    jobType: "digital.audit.v1",
    verificationMethod: "content.audit.v1",
    paymentToken: params.manifest.tokens.mock,
    paymentAmount: DEFAULT_PAYMENT_AMOUNT,
    clientBond: DEFAULT_CLIENT_BOND,
    workerBond: DEFAULT_WORKER_BOND,
    workDeadline: Number(params.blockTimestamp + DEFAULT_WORK_DEADLINE_SECONDS),
    challengeDeadlineSeconds: Number(DEFAULT_CHALLENGE_DEADLINE_SECONDS),
    spec: {
      blobId: `atlantic-release3a-${params.scenarioId}`,
      contentHash: hashScenarioPart(params.manifest.deploymentId, params.scenarioId, "content"),
      schema: "pharos.release3a.acceptance.v1",
      accessPolicyHash: hashScenarioPart(params.manifest.deploymentId, params.scenarioId, "policy"),
    },
  };
}

export function buildRelease3AAcceptanceScenarios(
  manifest: Release3ADeploymentManifest,
  blockTimestamp: bigint,
): Release3AAcceptanceScenarioTemplate[] {
  const resultHash = manifest.constructor.expectedArtifactHash;
  const openTimeout = blockTimestamp + DEFAULT_CHALLENGE_DEADLINE_SECONDS + 1n;
  const templates: Array<{
    id: Release3AAcceptanceScenarioTemplate["id"];
    title: string;
    opener: Release3AAcceptanceScenarioTemplate["opener"];
    kind: Release3AAcceptanceScenarioTemplate["kind"];
    ruling: Release3AAcceptanceSettlementRuling | null;
  }> = [
    {
      id: "worker-100" as const,
      title: "Worker 100%",
      opener: "client" as const,
      kind: "settle" as const,
      ruling: {
        clientAwardBps: 0,
        workerAwardBps: 10_000,
        clientBondSlashBps: 0,
        workerBondSlashBps: 0,
        rulingHash: hashScenarioPart(manifest.deploymentId, "worker-100", "ruling"),
      },
    },
    {
      id: "client-100" as const,
      title: "Client 100%",
      opener: "worker" as const,
      kind: "settle" as const,
      ruling: {
        clientAwardBps: 10_000,
        workerAwardBps: 0,
        clientBondSlashBps: 0,
        workerBondSlashBps: 0,
        rulingHash: hashScenarioPart(manifest.deploymentId, "client-100", "ruling"),
      },
    },
    {
      id: "split-6000-4000" as const,
      title: "Split 6000/4000",
      opener: "client" as const,
      kind: "settle" as const,
      ruling: {
        clientAwardBps: 6_000,
        workerAwardBps: 4_000,
        clientBondSlashBps: 1_000,
        workerBondSlashBps: 2_000,
        rulingHash: hashScenarioPart(manifest.deploymentId, "split-6000-4000", "ruling"),
      },
    },
    {
      id: "timeout" as const,
      title: "Timeout",
      opener: "client" as const,
      kind: "timeout" as const,
      ruling: null,
    },
  ];

  return templates.map((template) => {
    const proof = `0x${Buffer.from(`proof:${manifest.deploymentId}:${template.id}`).toString("hex")}` as Hex;
    const proofHash = keccak256(proof);
    const claimHash = hashScenarioPart(manifest.deploymentId, template.id, "claim");
    const evidenceHash = hashScenarioPart(manifest.deploymentId, template.id, "evidence");
    const evidenceURI = `ipfs://${manifest.deploymentId}/${template.id}/evidence.json`;
    const terms = buildCanonicalTerms({
      manifest,
      scenarioId: template.id,
      blockTimestamp,
    });
    const expectedAllocation = allocateSettlement({
      paymentAmount: terms.paymentAmount,
      clientBond: terms.clientBond,
      workerBond: terms.workerBond,
      ruling: template.ruling,
    });

    return {
      ...template,
      claimHash,
      evidenceHash,
      evidenceURI,
      proof,
      proofHash,
      resultHash,
      rulingHash: template.ruling?.rulingHash ?? null,
      timeoutEligibleAt: template.kind === "timeout" ? openTimeout : null,
      terms,
      expectedAllocation,
    };
  });
}

export function summarizeRelease3AAcceptanceScenarioStatus(
  input: Release3AAcceptanceScenarioStatusInput,
): "pending" | "passed" {
  const missingTx = Object.values(input.requiredTransactionHashes).some((value) => !value);
  if (missingTx) return "pending";

  if (input.kind === "settle") {
    if (!input.requiredTransactionHashes.submitRuling || !input.actualRulingHash) return "pending";
    if (input.actualRulingHash !== input.requiredTransactionHashes.submitRuling) return "pending";
  }

  if (input.kind === "timeout") {
    if (input.timeoutEligible === false) return "pending";
    if (!input.requiredTransactionHashes.timeoutDispute) return "pending";
  }

  if (!input.actualReceiptHash || input.actualReceiptHash !== input.expectedReceiptHash) {
    return "pending";
  }

  return "passed";
}

function readDeploymentManifest(manifestPath: string): Release3ADeploymentManifest {
  const filePath = resolve(manifestPath);
  if (!existsSync(filePath)) {
    throw new Error(`Release 3A deployment manifest not found: ${manifestPath}`);
  }
  return parseRelease3ADeploymentManifest(JSON.parse(readFileSync(filePath, "utf8")));
}

function buildRuntimeClients(params: {
  rpcUrl: string;
  clientPrivateKey: Hash;
  workerPrivateKey: Hash;
}) {
  const transport = http(params.rpcUrl, {
    fetchFn: createRateLimitedFetch(),
    retryCount: 8,
    retryDelay: 2_000,
  });
  const clientAccount = privateKeyToAccount(params.clientPrivateKey);
  const workerAccount = privateKeyToAccount(params.workerPrivateKey);
  const publicClient = createPublicClient({
    chain: pharosAtlantic,
    transport,
    pollingInterval: 4_000,
  });
  const clientWallet = createWalletClient({
    account: clientAccount,
    chain: pharosAtlantic,
    transport,
  });
  const workerWallet = createWalletClient({
    account: workerAccount,
    chain: pharosAtlantic,
    transport,
  });
  return { publicClient, clientWallet, workerWallet, clientAccount, workerAccount };
}

function parseRuntimePrivateKeys(env: NodeJS.ProcessEnv) {
  return {
    clientPrivateKey: parseHexPrivateKey(
      "PHAROS_RELEASE3A_CLIENT_PRIVATE_KEY",
      env.PHAROS_RELEASE3A_CLIENT_PRIVATE_KEY,
    ),
    workerPrivateKey: parseHexPrivateKey(
      "PHAROS_RELEASE3A_WORKER_PRIVATE_KEY",
      env.PHAROS_RELEASE3A_WORKER_PRIVATE_KEY,
    ),
    arbitratorPrivateKey: env.PHAROS_RELEASE3A_ARBITRATOR_PRIVATE_KEY
      ? parseHexPrivateKey(
          "PHAROS_RELEASE3A_ARBITRATOR_PRIVATE_KEY",
          env.PHAROS_RELEASE3A_ARBITRATOR_PRIVATE_KEY,
        )
      : undefined,
  };
}

function formatBalance(balance: bigint): string {
  return balance.toString();
}

async function sendContract(
  publicClient: RuntimePublicClient,
  wallet: WalletLike,
  params: {
    address: Address;
    abi: readonly unknown[];
    functionName: string;
    args: readonly unknown[];
  },
) {
  const account = wallet.account;
  if (!account) {
    throw new Error("Wallet client account is required");
  }
  const hash = await wallet.writeContract({
    account,
    address: params.address,
    abi: params.abi,
    functionName: params.functionName,
    args: params.args,
    chain: wallet.chain,
  } as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { hash, receipt };
}

async function createJobWithReceipt(params: {
  publicClient: RuntimePublicClient;
  wallet: WalletLike;
  terms: RuntimeJobTerms;
  client: Address;
  nonce: bigint;
  deadline: number;
  signature: Hex;
  manager: Address;
}) {
  const { hash, receipt } = await sendContract(params.publicClient, params.wallet, {
    address: params.manager,
    abi: managerAbi,
    functionName: "createJob",
    args: [
      {
        ...params.terms,
        workDeadline: BigInt(params.terms.workDeadline),
        challengeDeadlineSeconds: BigInt(params.terms.challengeDeadlineSeconds),
      },
      params.client,
      params.nonce,
      BigInt(params.deadline),
      params.signature,
    ],
  });
  const [created] = parseEventLogs({
    abi: registryAbi,
    eventName: "JobCreated",
    logs: receipt.logs as any,
  });
  if (!created) {
    throw new Error("JobCreated event was not emitted");
  }
  return { hash, jobId: created.args.jobId as Hash };
}

function toReceiptSummary(
  receipt: SettlementReceipt,
  receiptHash: Hash,
): {
  receiptHash: Hash;
  settlementHash: Hash;
  terminalState: number;
  clientBond: string;
  workerBond: string;
  paymentAmount: string;
  treasuryFee: string;
  resultHash: Hash;
  evidenceHash: Hash;
  disputeClaimHash: Hash;
  disputeEvidenceHash: Hash;
  rulingHash: Hash;
  timestamp: string;
} {
  return {
    receiptHash,
    settlementHash: receipt.settlementHash,
    terminalState: receipt.terminalState,
    clientBond: receipt.clientBond.toString(),
    workerBond: receipt.workerBond.toString(),
    paymentAmount: receipt.paymentAmount.toString(),
    treasuryFee: receipt.treasuryFee.toString(),
    resultHash: receipt.resultHash,
    evidenceHash: receipt.evidenceHash,
    disputeClaimHash: receipt.disputeClaimHash,
    disputeEvidenceHash: receipt.disputeEvidenceHash,
    rulingHash: receipt.rulingHash,
    timestamp: receipt.timestamp.toString(),
  };
}

function walletAddress(wallet: RuntimeWallet, name: string): Address {
  const address = wallet.account?.address;
  if (!address) {
    throw new Error(`Release 3A ${name} wallet is missing an account address`);
  }
  return getAddress(address);
}

async function readTokenBalance(
  publicClient: RuntimePublicClient,
  token: Address,
  account: Address,
): Promise<bigint> {
  return publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [account],
  });
}

async function readAllowance(
  publicClient: RuntimePublicClient,
  token: Address,
  owner: Address,
  spender: Address,
): Promise<bigint> {
  return publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [owner, spender],
  });
}

async function ensureAllowance(params: {
  publicClient: RuntimePublicClient;
  wallet: RuntimeWallet;
  token: Address;
  spender: Address;
  required: bigint;
  label: string;
}): Promise<Hash | null> {
  const owner = walletAddress(params.wallet, params.label);
  const allowance = await readAllowance(params.publicClient, params.token, owner, params.spender);
  if (allowance >= params.required) {
    return null;
  }
  const { hash } = await sendContract(params.publicClient, params.wallet as WalletLike, {
    address: params.token,
    abi: erc20Abi,
    functionName: "approve",
    args: [params.spender, params.required],
  });
  return hash;
}

function derivePreparedTimestamp(report: Release3AAcceptanceReport): bigint {
  const firstScenario = report.scenarios[0];
  if (!firstScenario) {
    throw new Error("Release 3A acceptance report must include at least one scenario");
  }
  return BigInt(firstScenario.terms.workDeadline) - DEFAULT_WORK_DEADLINE_SECONDS;
}

export function buildRelease3AApprovalPlan(input: {
  clientAddress: Address;
  workerAddress: Address;
  totalClientContribution: bigint;
  totalWorkerContribution: bigint;
}) {
  if (getAddress(input.clientAddress) === getAddress(input.workerAddress)) {
    const combinedContribution =
      input.totalClientContribution + input.totalWorkerContribution;
    return {
      clientBalanceRequired: combinedContribution,
      workerBalanceRequired: combinedContribution,
      clientAllowanceRequired: combinedContribution,
      workerAllowanceRequired: 0n,
    };
  }

  return {
    clientBalanceRequired: input.totalClientContribution,
    workerBalanceRequired: input.totalWorkerContribution,
    clientAllowanceRequired: input.totalClientContribution,
    workerAllowanceRequired: input.totalWorkerContribution,
  };
}

function summarizeExpectedFinal(params: {
  report: Release3AAcceptanceReport;
  scenarios: Release3AAcceptanceScenarioTemplate[];
}): Record<"client" | "worker" | "treasury" | "vault", string> {
  const totals = params.scenarios.reduce(
    (accumulator, scenario) => {
      accumulator.clientContribution +=
        scenario.terms.paymentAmount + scenario.terms.clientBond;
      accumulator.workerContribution += scenario.terms.workerBond;
      accumulator.client += scenario.expectedAllocation.clientDelta;
      accumulator.worker += scenario.expectedAllocation.workerDelta;
      accumulator.treasury += scenario.expectedAllocation.treasuryDelta;
      return accumulator;
    },
    {
      clientContribution: 0n,
      workerContribution: 0n,
      client: 0n,
      worker: 0n,
      treasury: 0n,
    },
  );
  return {
    client: formatBalance(
      BigInt(params.report.balances.starting.client)
      - totals.clientContribution
      + totals.client,
    ),
    worker: formatBalance(
      BigInt(params.report.balances.starting.worker)
      - totals.workerContribution
      + totals.worker,
    ),
    treasury: formatBalance(BigInt(params.report.balances.starting.treasury) + totals.treasury),
    vault: params.report.balances.starting.vault,
  };
}

async function writeAcceptanceReport(
  params: Release3AAcceptanceRuntimeParams | Release3AAcceptanceVerifyRuntimeParams,
  report: Release3AAcceptanceReport,
): Promise<void> {
  const serialized = stringifyRelease3AAcceptanceReport(report);
  if (params.writeReport) {
    await params.writeReport(params.outputPath, serialized);
    return;
  }
  writeFileAtomic(resolve(params.outputPath), serialized);
}

function assertRecordedTxHash(value: string | null | undefined, label: string): Hash | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (!txHashSchema.test(value)) {
    throw new Error(`Invalid ${label} transaction hash`);
  }
  return value as Hash;
}

async function getVerifiedTransactionReceipt(params: {
  publicClient: RuntimePublicClient;
  hash: Hash;
  expectedChainId: number;
  expectedTo: Address;
  label: string;
}): Promise<{
  status: "success" | "reverted";
  to: Address | null;
  logs: any[];
}> {
  const chainId = await params.publicClient.getChainId();
  const receipt = await params.publicClient.getTransactionReceipt({ hash: params.hash });
  if (chainId !== params.expectedChainId) {
    throw new Error(
      `Unexpected ${params.label} transaction chain: expected ${params.expectedChainId}, got ${chainId}`,
    );
  }
  if (receipt.status !== "success") {
    throw new Error(`Transaction ${params.label} did not succeed`);
  }
  if (
    !receipt.to
    || getAddress(receipt.to) !== getAddress(params.expectedTo)
  ) {
    throw new Error(
      `Unexpected ${params.label} transaction target: expected ${params.expectedTo}, got ${receipt.to ?? "null"}`,
    );
  }
  return receipt;
}

function parseSingleEvent<T>(abi: readonly unknown[], eventName: string, logs: any[], label: string): T {
  const [event] = parseEventLogs({ abi, eventName, logs: logs as any }) as unknown as Array<{
    args: T;
  }>;
  if (!event) {
    throw new Error(`Missing ${label} event`);
  }
  return event.args as T;
}

export async function prepareRelease3AAcceptanceWithRuntime(
  params: Release3AAcceptanceRuntimeParams,
): Promise<Release3AAcceptanceReport> {
  const manifest = params.manifest;
  const outputPath = resolveRelease3AAcceptanceOutputPath(params.outputPath);
  const publicClient = params.publicClient;
  const clientWallet = params.clientWallet;
  const workerWallet = params.workerWallet;
  const clientAddress = walletAddress(params.clientWallet, "client");
  const workerAddress = walletAddress(params.workerWallet, "worker");

  const actualChainId = await params.publicClient.getChainId();
  if (actualChainId !== manifest.chain.id) {
    throw new Error(
      `Release 3A manifest chain mismatch: rpc=${actualChainId} manifest=${manifest.chain.id}`,
    );
  }

  const arbitratorCode = await publicClient.getCode({
    address: manifest.constructor.arbitrator,
  });
  if (!arbitratorCode || arbitratorCode === "0x") {
    throw new Error("Configured Release 3A arbitrator must be a deployed contract");
  }

  const codeCheckAddresses: Array<[string, Address]> = [
    ["manager", manifest.core.manager],
    ["registry", manifest.core.registry],
    ["vault", manifest.core.vault],
    ["receipts", manifest.core.receipts],
    ["assignment", manifest.modules.assignment],
    ["payment", manifest.modules.payment],
    ["verifier", manifest.modules.verifier],
    ["dispute", manifest.modules.dispute],
    ["bond", manifest.modules.bond],
    ["fee", manifest.modules.fee],
    ["token", manifest.tokens.mock],
  ];
  for (const [name, address] of codeCheckAddresses) {
    const code = await publicClient.getCode({ address });
    if (!code || code === "0x") {
      throw new Error(`Missing bytecode at Release 3A ${name} address ${address}`);
    }
  }

  const block = await params.publicClient.getBlock();
  const startBalances = {
    client: await readTokenBalance(params.publicClient, manifest.tokens.mock, clientAddress),
    worker: await readTokenBalance(params.publicClient, manifest.tokens.mock, workerAddress),
    treasury: await readTokenBalance(params.publicClient, manifest.tokens.mock, manifest.constructor.treasury),
    vault: await readTokenBalance(params.publicClient, manifest.tokens.mock, manifest.core.vault),
  } as const;

  const scenarios = buildRelease3AAcceptanceScenarios(manifest, block.timestamp);
  const totalClientContribution = scenarios.reduce(
    (sum, scenario) => sum + scenario.terms.paymentAmount + scenario.terms.clientBond,
    0n,
  );
  const totalWorkerContribution = scenarios.reduce((sum, scenario) => sum + scenario.terms.workerBond, 0n);
  const approvalPlan = buildRelease3AApprovalPlan({
    clientAddress,
    workerAddress,
    totalClientContribution,
    totalWorkerContribution,
  });
  if (startBalances.client < approvalPlan.clientBalanceRequired) {
    throw new Error(
      `Insufficient client token balance for Release 3A acceptance: have ${startBalances.client}, need ${approvalPlan.clientBalanceRequired}`,
    );
  }
  if (startBalances.worker < approvalPlan.workerBalanceRequired) {
    throw new Error(
      `Insufficient worker token balance for Release 3A acceptance: have ${startBalances.worker}, need ${approvalPlan.workerBalanceRequired}`,
    );
  }

  if (manifest.constructor.selectedWorker !== workerAddress) {
    throw new Error(
      `Selected worker mismatch: manifest=${manifest.constructor.selectedWorker} wallet=${workerAddress}`,
    );
  }

  const clientApproval = await ensureAllowance({
    publicClient: params.publicClient,
    wallet: params.clientWallet,
    token: manifest.tokens.mock,
    spender: manifest.core.vault,
    required: approvalPlan.clientAllowanceRequired,
    label: "client",
  });
  const workerApproval = await ensureAllowance({
    publicClient: params.publicClient,
    wallet: params.workerWallet,
    token: manifest.tokens.mock,
    spender: manifest.core.vault,
    required: approvalPlan.workerAllowanceRequired,
    label: "worker",
  });

  const scenariosRuntime: Release3AAcceptanceScenarioRuntime[] = [];

  for (const scenario of scenarios) {
    const canonicalTerms = {
      ...scenario.terms,
      workDeadline: BigInt(scenario.terms.workDeadline),
      challengeDeadlineSeconds: BigInt(scenario.terms.challengeDeadlineSeconds),
    };
    const nonce = (await publicClient.readContract({
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "createJobNonce",
      args: [clientAddress],
    })) as bigint;
    const deadline = Number(block.timestamp + 3_600n);
    const signature = await clientWallet.signTypedData!({
      domain: {
        name: "Pharos x402 Escrow Network",
        version: "1",
        chainId: manifest.chain.id,
        verifyingContract: manifest.core.manager,
      },
      types: {
        CreateJobIntent: [
          { name: "client", type: "address" },
          { name: "termsHash", type: "bytes32" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint64" },
        ],
      },
      primaryType: "CreateJobIntent",
      message: {
        client: clientAddress,
        termsHash: keccak256(
          encodeAbiParameters(
            [
              {
                type: "tuple",
                name: "terms",
                components: [
                  { name: "schema", type: "string" },
                  { name: "jobType", type: "string" },
                  { name: "verificationMethod", type: "string" },
                  { name: "paymentToken", type: "address" },
                  { name: "paymentAmount", type: "uint256" },
                  { name: "clientBond", type: "uint256" },
                  { name: "workerBond", type: "uint256" },
                  { name: "workDeadline", type: "uint64" },
                  { name: "challengeDeadlineSeconds", type: "uint64" },
                  {
                    name: "spec",
                    type: "tuple",
                    components: [
                      { name: "blobId", type: "string" },
                      { name: "contentHash", type: "bytes32" },
                      { name: "schema", type: "string" },
                      { name: "accessPolicyHash", type: "bytes32" },
                    ],
                  },
                ],
              },
            ] as const,
            [canonicalTerms],
          ),
        ),
        nonce,
        deadline: BigInt(deadline),
      },
    });

    const { hash: createJobHash, jobId } = await createJobWithReceipt({
      publicClient,
      wallet: clientWallet,
      terms: canonicalTerms,
      client: clientAddress,
      nonce,
      deadline,
      signature,
      manager: manifest.core.manager,
    });

    const assignment = await sendContract(publicClient, clientWallet, {
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "assignDirect",
      args: [
        jobId,
        manifest.constructor.selectedWorker,
        {
          assignment: manifest.modules.assignment,
          payment: manifest.modules.payment,
          verifier: manifest.modules.verifier,
          dispute: manifest.modules.dispute,
          bond: manifest.modules.bond,
          fee: manifest.modules.fee,
        },
      ],
    });
    const funding = await sendContract(publicClient, clientWallet, {
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "fundJob",
      args: [jobId],
    });
    const acceptance = await sendContract(publicClient, workerWallet, {
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "acceptAssignment",
      args: [jobId],
    });
    const start = await sendContract(publicClient, workerWallet, {
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "startWork",
      args: [jobId],
    });
    const submission = await sendContract(publicClient, workerWallet, {
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "submitResult",
      args: [jobId, scenario.resultHash, scenario.proof],
    });
    const verification = await sendContract(publicClient, clientWallet, {
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "verifyResult",
      args: [jobId],
    });
    const openerWallet = scenario.opener === "client" ? clientWallet : workerWallet;
    const opening = await sendContract(publicClient, openerWallet, {
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "openDispute",
      args: [jobId, scenario.claimHash, scenario.evidenceHash, scenario.evidenceURI],
    });

    const dispute = (await publicClient.readContract({
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "getDispute",
      args: [jobId],
    })) as { resolutionDeadline: bigint };

    const expectedAllocation = allocateSettlement({
      paymentAmount: scenario.terms.paymentAmount,
      clientBond: scenario.terms.clientBond,
      workerBond: scenario.terms.workerBond,
      ruling: scenario.ruling,
    });
    const expectedSettlement = scenario.ruling
      ? {
          workerRecipient: manifest.constructor.selectedWorker,
          workerPayment:
            scenario.terms.paymentAmount -
            (scenario.terms.paymentAmount * BigInt(scenario.ruling.clientAwardBps)) / BPS_DENOMINATOR -
            expectedAllocation.treasuryFee +
            ((scenario.terms.clientBond * BigInt(scenario.ruling.clientBondSlashBps)) /
              BPS_DENOMINATOR),
          clientRecipient: clientAddress,
          clientRefund:
            (scenario.terms.paymentAmount * BigInt(scenario.ruling.clientAwardBps)) /
              BPS_DENOMINATOR +
            scenario.terms.clientBond -
            ((scenario.terms.clientBond * BigInt(scenario.ruling.clientBondSlashBps)) /
              BPS_DENOMINATOR) +
            ((scenario.terms.workerBond * BigInt(scenario.ruling.workerBondSlashBps)) /
              BPS_DENOMINATOR),
          workerBondRecipient: manifest.constructor.selectedWorker,
          workerBondRefund:
            scenario.terms.workerBond -
            ((scenario.terms.workerBond * BigInt(scenario.ruling.workerBondSlashBps)) /
              BPS_DENOMINATOR),
          treasury: manifest.constructor.treasury,
          treasuryFee: expectedAllocation.treasuryFee,
        }
      : {
          workerRecipient: manifest.constructor.selectedWorker,
          workerPayment: 0n,
          clientRecipient: clientAddress,
          clientRefund: scenario.terms.paymentAmount + scenario.terms.clientBond,
          workerBondRecipient: manifest.constructor.selectedWorker,
          workerBondRefund: scenario.terms.workerBond,
          treasury: ZERO_ADDRESS,
          treasuryFee: 0n,
        };

    const runtime: Release3AAcceptanceScenarioRuntime = {
      ...scenario,
      timeoutEligibleAt:
        scenario.kind === "timeout" ? dispute.resolutionDeadline + 1n : scenario.timeoutEligibleAt,
      jobId,
      resolutionDeadline: dispute.resolutionDeadline,
      transactions: {
        createJob: createJobHash,
        assignDirect: assignment.hash,
        fundJob: funding.hash,
        acceptAssignment: acceptance.hash,
        startWork: start.hash,
        submitResult: submission.hash,
        verifyResult: verification.hash,
        openDispute: opening.hash,
      },
      expectedSettlementHash: settlementHash(expectedSettlement),
    };
    scenariosRuntime.push(runtime);
  }

  const totalExpectedDelta = scenariosRuntime.reduce(
    (accumulator, scenario) => {
      accumulator.client += scenario.expectedAllocation.clientDelta;
      accumulator.worker += scenario.expectedAllocation.workerDelta;
      accumulator.treasury += scenario.expectedAllocation.treasuryDelta;
      return accumulator;
    },
    { client: 0n, worker: 0n, treasury: 0n },
  );

  const report: Release3AAcceptanceReport = {
    mode: params.mode,
    manifestPath: params.manifestPath,
    outputPath,
    chain: manifest.chain,
    arbitratorMode: params.arbitratorMode,
    preparedAtBlockTimestamp: block.timestamp.toString(),
    wallets: {
      client: clientAddress,
      worker: workerAddress,
      treasury: manifest.constructor.treasury,
      arbitrator: manifest.constructor.arbitrator,
    },
    approvals: {
      client: clientApproval,
      worker: workerApproval,
    },
    balances: {
      starting: {
        client: formatBalance(startBalances.client),
        worker: formatBalance(startBalances.worker),
        treasury: formatBalance(startBalances.treasury),
        vault: formatBalance(startBalances.vault),
      },
      expectedFinal: {
        client: formatBalance(
          startBalances.client - totalClientContribution + totalExpectedDelta.client,
        ),
        worker: formatBalance(
          startBalances.worker - totalWorkerContribution + totalExpectedDelta.worker,
        ),
        treasury: formatBalance(startBalances.treasury + totalExpectedDelta.treasury),
        vault: formatBalance(startBalances.vault),
      },
    },
    token: manifest.tokens.mock,
    scenarios: scenariosRuntime.map((scenario) => ({
      ...scenario,
      status: "pending" as const,
      rulingCalldata: scenario.ruling
        ? encodeFunctionData({
            abi: multisigDisputeAbi,
            functionName: "submitRuling",
            args: [scenario.jobId, scenario.ruling],
          })
        : undefined,
    })),
  };

  await writeAcceptanceReport(params, report);
  return report;
}

export async function prepareRelease3AAcceptance(
  env: NodeJS.ProcessEnv,
  argv: readonly string[],
): Promise<Release3AAcceptanceReport> {
  const cli = parseRelease3AAcceptanceCli(argv);
  const manifestPath = resolveRelease3AManifestPath(env.PHAROS_RELEASE3A_MANIFEST_PATH);
  const outputPath = resolveRelease3AAcceptanceOutputPath(env.PHAROS_RELEASE3A_ACCEPTANCE_FILE);
  const manifest = readDeploymentManifest(manifestPath);
  const { rpcUrl, chainId } = getPharosAtlanticConfig(env);
  const keys = parseRuntimePrivateKeys(env);
  const { publicClient, clientWallet, workerWallet } = buildRuntimeClients({
    rpcUrl,
    clientPrivateKey: keys.clientPrivateKey,
    workerPrivateKey: keys.workerPrivateKey,
  });
  if ((await publicClient.getChainId()) !== chainId) {
    throw new Error(`Release 3A RPC chain mismatch for acceptance prepare: expected ${chainId}`);
  }

  return prepareRelease3AAcceptanceWithRuntime({
    manifest,
    manifestPath,
    outputPath,
    mode: cli.mode,
    arbitratorMode: cli.arbitratorMode,
    publicClient,
    clientWallet,
    workerWallet,
  });
}

export async function verifyRelease3AAcceptanceWithRuntime(
  params: Release3AAcceptanceVerifyRuntimeParams,
): Promise<Release3AAcceptanceReport> {
  const manifest = params.manifest;
  const outputPath = resolveRelease3AAcceptanceOutputPath(params.outputPath);
  const publicClient = params.publicClient;
  const clientWallet = params.clientWallet;
  const workerWallet = params.workerWallet;
  const clientAddress = walletAddress(clientWallet, "client");
  const workerAddress = walletAddress(workerWallet, "worker");

  const actualChainId = await publicClient.getChainId();
  if (actualChainId !== manifest.chain.id) {
    throw new Error(
      `Release 3A manifest chain mismatch: rpc=${actualChainId} manifest=${manifest.chain.id}`,
    );
  }
  if (params.report.chain.id !== manifest.chain.id || params.report.chain.network !== manifest.chain.network) {
    throw new Error("Release 3A report chain does not match the loaded manifest");
  }
  if (params.report.token !== manifest.tokens.mock) {
    throw new Error("Release 3A report token does not match the manifest token");
  }
  if (
    params.report.wallets.client !== clientAddress
    || params.report.wallets.worker !== workerAddress
    || params.report.wallets.treasury !== manifest.constructor.treasury
    || params.report.wallets.arbitrator !== manifest.constructor.arbitrator
  ) {
    throw new Error("Release 3A report wallet bindings do not match the provided keys and manifest");
  }
  if (manifest.constructor.selectedWorker !== workerAddress) {
    throw new Error("Release 3A selected worker does not match the provided worker key");
  }

  const preparedAtBlockTimestamp = params.report.preparedAtBlockTimestamp
    ? BigInt(params.report.preparedAtBlockTimestamp)
    : derivePreparedTimestamp(params.report);
  const expectedScenarios = buildRelease3AAcceptanceScenarios(manifest, preparedAtBlockTimestamp);
  if (expectedScenarios.length !== params.report.scenarios.length) {
    throw new Error("Release 3A report scenario count does not match the manifest-derived scenarios");
  }

  const scenarioMatches = expectedScenarios.every((expectedScenario, index) => {
    const actualScenario = params.report.scenarios[index];
    if (!actualScenario || actualScenario.id !== expectedScenario.id) return false;
    if (actualScenario.claimHash !== expectedScenario.claimHash) return false;
    if (actualScenario.evidenceHash !== expectedScenario.evidenceHash) return false;
    if (actualScenario.evidenceURI !== expectedScenario.evidenceURI) return false;
    if (actualScenario.proofHash !== expectedScenario.proofHash) return false;
    if (actualScenario.resultHash !== expectedScenario.resultHash) return false;
    if (actualScenario.rulingHash !== expectedScenario.rulingHash) return false;
    const expectedTimeoutEligibleAt =
      expectedScenario.kind === "timeout"
        ? BigInt(actualScenario.resolutionDeadline) + 1n
        : null;
    if (
      String(actualScenario.timeoutEligibleAt ?? null)
      !== String(expectedTimeoutEligibleAt)
    ) return false;
    const actualTerms = actualScenario.terms as unknown as Record<string, unknown>;
    const expectedTerms = expectedScenario.terms as unknown as Record<string, unknown>;
    const numericKeys = ["paymentAmount", "clientBond", "workerBond", "workDeadline", "challengeDeadlineSeconds"] as const;
    for (const key of numericKeys) {
      const actualValue = actualTerms[key] as string | number | bigint;
      const expectedValue = expectedTerms[key] as string | number | bigint;
      if (BigInt(actualValue) !== BigInt(expectedValue)) {
        return false;
      }
    }
    const actualSpec = actualTerms.spec as Record<string, unknown>;
    const expectedSpec = expectedTerms.spec as Record<string, unknown>;
    if (actualSpec.blobId !== expectedSpec.blobId) return false;
    if (actualSpec.schema !== expectedSpec.schema) return false;
    if (actualSpec.contentHash !== expectedSpec.contentHash) return false;
    if (actualSpec.accessPolicyHash !== expectedSpec.accessPolicyHash) return false;
    const actualAllocation = actualScenario.expectedAllocation as Record<string, unknown>;
    const expectedAllocation = expectedScenario.expectedAllocation;
    if (BigInt(actualAllocation.clientDelta as string | number | bigint) !== expectedAllocation.clientDelta) return false;
    if (BigInt(actualAllocation.workerDelta as string | number | bigint) !== expectedAllocation.workerDelta) return false;
    if (BigInt(actualAllocation.treasuryDelta as string | number | bigint) !== expectedAllocation.treasuryDelta) return false;
    if (BigInt(actualAllocation.treasuryFee as string | number | bigint) !== expectedAllocation.treasuryFee) return false;
    return true;
  });
  if (!scenarioMatches) {
    throw new Error("Release 3A report scenario definitions do not match the manifest");
  }

  for (const scenario of params.report.scenarios) {
    if (scenario.kind === "settle") {
      if (!scenario.rulingCalldata) {
        throw new Error(`Missing ruling calldata for settlement scenario ${scenario.id}`);
      }
      const expectedCalldata = encodeFunctionData({
        abi: multisigDisputeAbi,
        functionName: "submitRuling",
        args: [scenario.jobId, scenario.ruling!],
      });
      if (scenario.rulingCalldata !== expectedCalldata) {
        throw new Error(`Release 3A ruling calldata mismatch for scenario ${scenario.id}`);
      }
    } else if (scenario.rulingCalldata !== undefined) {
      throw new Error(`Timeout scenario ${scenario.id} must not include ruling calldata`);
    }
  }

  const vaultBalanceAbi = [
    {
      type: "function",
      name: "balanceOfJob",
      stateMutability: "view",
      inputs: [{ name: "jobId", type: "bytes32" }],
      outputs: [
        {
          type: "tuple",
          components: [
            { name: "token", type: "address" },
            { name: "paymentAmount", type: "uint256" },
            { name: "clientBond", type: "uint256" },
            { name: "workerBond", type: "uint256" },
          ],
        },
      ],
    },
    {
      type: "function",
      name: "outstandingLiability",
      stateMutability: "view",
      inputs: [{ name: "token", type: "address" }],
      outputs: [{ type: "uint256" }],
    },
  ] as const;
  const disputeAbi = [
    {
      type: "function",
      name: "getRuling",
      stateMutability: "view",
      inputs: [{ name: "jobId", type: "bytes32" }],
      outputs: [
        {
          name: "ruling",
          type: "tuple",
          components: [
            { name: "clientAwardBps", type: "uint16" },
            { name: "workerAwardBps", type: "uint16" },
            { name: "clientBondSlashBps", type: "uint16" },
            { name: "workerBondSlashBps", type: "uint16" },
            { name: "rulingHash", type: "bytes32" },
          ],
        },
        { name: "exists", type: "bool" },
      ],
    },
  ] as const;

  const approvalReceipts = {
    client: await getVerifiedTransactionReceipt({
      publicClient,
      hash: assertRecordedTxHash(params.report.approvals.client, "client approval")!,
      expectedChainId: manifest.chain.id,
      expectedTo: manifest.tokens.mock,
      label: "client approval",
    }),
    worker: await getVerifiedTransactionReceipt({
      publicClient,
      hash: assertRecordedTxHash(params.report.approvals.worker, "worker approval")!,
      expectedChainId: manifest.chain.id,
      expectedTo: manifest.tokens.mock,
      label: "worker approval",
    }),
  };
  void approvalReceipts;

  const scenarioStatuses: Array<Release3AAcceptanceReport["scenarios"][number]> = [];
  for (const scenario of params.report.scenarios) {
    const lifecycleHashes = [
      ["createJob", scenario.transactions.createJob, manifest.core.manager],
      ["assignDirect", scenario.transactions.assignDirect, manifest.core.manager],
      ["fundJob", scenario.transactions.fundJob, manifest.core.manager],
      ["acceptAssignment", scenario.transactions.acceptAssignment, manifest.core.manager],
      ["startWork", scenario.transactions.startWork, manifest.core.manager],
      ["submitResult", scenario.transactions.submitResult, manifest.core.manager],
      ["verifyResult", scenario.transactions.verifyResult, manifest.core.manager],
      ["openDispute", scenario.transactions.openDispute, manifest.core.manager],
    ] as const;
    for (const [label, hash, expectedTo] of lifecycleHashes) {
      const recordedHash = assertRecordedTxHash(hash, `${scenario.id} ${label}`);
      if (!recordedHash) {
        throw new Error(`Missing ${label} transaction hash for scenario ${scenario.id}`);
      }
      const receipt = await getVerifiedTransactionReceipt({
        publicClient,
        hash: recordedHash,
        expectedChainId: manifest.chain.id,
        expectedTo,
        label: `${scenario.id} ${label}`,
      });
      if (label === "createJob") {
        const created = parseSingleEvent<{ jobId: Hash; client: Address; termsHash: Hash }>(
          registryAbi,
          "JobCreated",
          receipt.logs,
          `${scenario.id} createJob`,
        );
        if (created.jobId !== scenario.jobId || created.client !== clientAddress) {
          throw new Error(`Create job event mismatch for scenario ${scenario.id}`);
        }
      }
      if (label === "openDispute") {
        const opened = parseSingleEvent<{
          jobId: Hash;
          openedBy: Address;
          claimHash: Hash;
          evidenceHash: Hash;
          evidenceURI: string;
          resolutionDeadline: bigint;
        }>(
          managerAbi,
          "DisputeOpened",
          receipt.logs,
          `${scenario.id} openDispute`,
        );
        if (
          opened.jobId !== scenario.jobId
          || opened.claimHash !== scenario.claimHash
          || opened.evidenceHash !== scenario.evidenceHash
          || opened.evidenceURI !== scenario.evidenceURI
        ) {
          throw new Error(`Open dispute event mismatch for scenario ${scenario.id}`);
        }
      }
    }

    const dispute = await publicClient.readContract({
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "getDispute",
      args: [scenario.jobId],
    }).catch(() => undefined);
    const ruling = await publicClient.readContract({
      address: manifest.modules.dispute,
      abi: disputeAbi,
      functionName: "getRuling",
      args: [scenario.jobId],
    }).catch(() => undefined as unknown as [unknown, boolean] | undefined);
    const receipt = await publicClient.readContract({
      address: manifest.core.receipts,
      abi: receiptAbi,
      functionName: "getReceipt",
      args: [scenario.jobId],
    }).catch(() => undefined);

    const now = (await publicClient.getBlock()).timestamp;
    let updatedScenario: Release3AAcceptanceReport["scenarios"][number] = {
      ...scenario,
      status: "pending",
    };

    if (scenario.kind === "settle") {
      if (ruling && Array.isArray(ruling) && ruling[1] && scenario.ruling) {
        const actualRuling = ruling[0] as Release3AAcceptanceSettlementRuling;
        if (
          actualRuling.clientAwardBps !== scenario.ruling.clientAwardBps
          || actualRuling.workerAwardBps !== scenario.ruling.workerAwardBps
          || actualRuling.clientBondSlashBps !== scenario.ruling.clientBondSlashBps
          || actualRuling.workerBondSlashBps !== scenario.ruling.workerBondSlashBps
          || actualRuling.rulingHash !== scenario.ruling.rulingHash
        ) {
          throw new Error(`Release 3A ruling mismatch for scenario ${scenario.id}`);
        }
      }
      if (scenario.status === "passed" && !scenario.transactions.resolveDispute) {
        throw new Error(`Scenario ${scenario.id} is passed but missing resolve transaction hash`);
      }
      if (ruling && Array.isArray(ruling) && ruling[1] && scenario.ruling && !receipt) {
        const { hash: resolveHash } = await sendContract(publicClient, clientWallet as WalletLike, {
          address: manifest.core.manager,
          abi: managerAbi,
          functionName: "resolveDispute",
          args: [scenario.jobId],
        });
        updatedScenario = {
          ...updatedScenario,
          transactions: {
            ...updatedScenario.transactions,
            resolveDispute: resolveHash,
          },
        };
      }
      if (scenario.transactions.resolveDispute) {
        const resolveReceipt = await getVerifiedTransactionReceipt({
          publicClient,
          hash: assertRecordedTxHash(scenario.transactions.resolveDispute, `scenario ${scenario.id} resolveDispute`)!,
          expectedChainId: manifest.chain.id,
          expectedTo: manifest.core.manager,
          label: `${scenario.id} resolveDispute`,
        });
        const resolved = parseSingleEvent<{
          jobId: Hash;
          rulingHash: Hash;
          settlementHash: Hash;
        }>(managerAbi, "DisputeResolved", resolveReceipt.logs, `${scenario.id} resolveDispute`);
        if (
          resolved.jobId !== scenario.jobId
          || resolved.rulingHash !== scenario.ruling?.rulingHash
          || resolved.settlementHash !== scenario.expectedSettlementHash
        ) {
          throw new Error(`Resolve dispute event mismatch for scenario ${scenario.id}`);
        }
      }
      const settled = (await publicClient.readContract({
        address: manifest.core.receipts,
        abi: receiptAbi,
        functionName: "getReceipt",
        args: [scenario.jobId],
      }).catch(() => undefined)) as SettlementReceipt | undefined;
      if (settled) {
        if (
          settled.disputeClaimHash !== scenario.claimHash
          || settled.disputeEvidenceHash !== scenario.evidenceHash
          || settled.resultHash !== scenario.resultHash
          || settled.evidenceHash !== scenario.proofHash
          || settled.rulingHash !== scenario.ruling?.rulingHash
        ) {
          throw new Error(`Release 3A receipt commitment mismatch for scenario ${scenario.id}`);
        }
        if (settled.settlementHash !== scenario.expectedSettlementHash) {
          throw new Error(`Release 3A settlement commitment mismatch for scenario ${scenario.id}`);
        }
        const actualReceiptHash = hashSettlementReceipt(settled);
        updatedScenario = {
          ...updatedScenario,
          status: "passed",
          receipt: toReceiptSummary(settled, actualReceiptHash),
        };
      }
    } else if (scenario.kind === "timeout") {
      const eligibleAt = scenario.timeoutEligibleAt ?? 0n;
      if (scenario.status === "passed" && !scenario.transactions.timeoutDispute) {
        throw new Error(`Scenario ${scenario.id} is passed but missing timeout transaction hash`);
      }
      if (!receipt && now >= eligibleAt) {
        const { hash: timeoutHash } = await sendContract(publicClient, clientWallet as WalletLike, {
          address: manifest.core.manager,
          abi: managerAbi,
          functionName: "timeoutDispute",
          args: [scenario.jobId],
        });
        updatedScenario = {
          ...updatedScenario,
          transactions: {
            ...updatedScenario.transactions,
            timeoutDispute: timeoutHash,
          },
        };
      }
      if (scenario.transactions.timeoutDispute) {
        const timeoutReceipt = await getVerifiedTransactionReceipt({
          publicClient,
          hash: assertRecordedTxHash(scenario.transactions.timeoutDispute, `scenario ${scenario.id} timeoutDispute`)!,
          expectedChainId: manifest.chain.id,
          expectedTo: manifest.core.manager,
          label: `${scenario.id} timeoutDispute`,
        });
        const timedOutEvent = parseSingleEvent<{ jobId: Hash; settlementHash: Hash }>(
          managerAbi,
          "DisputeTimedOut",
          timeoutReceipt.logs,
          `${scenario.id} timeoutDispute`,
        );
        if (
          timedOutEvent.jobId !== scenario.jobId
          || timedOutEvent.settlementHash !== scenario.expectedSettlementHash
        ) {
          throw new Error(`Timeout dispute event mismatch for scenario ${scenario.id}`);
        }
      }
      const timedOut = (await publicClient.readContract({
        address: manifest.core.receipts,
        abi: receiptAbi,
        functionName: "getReceipt",
        args: [scenario.jobId],
      }).catch(() => undefined)) as SettlementReceipt | undefined;
      if (timedOut) {
        if (
          timedOut.disputeClaimHash !== scenario.claimHash
          || timedOut.disputeEvidenceHash !== scenario.evidenceHash
          || timedOut.resultHash !== scenario.resultHash
          || timedOut.evidenceHash !== scenario.proofHash
          || timedOut.rulingHash !== "0x0000000000000000000000000000000000000000000000000000000000000000"
        ) {
          throw new Error(`Release 3A timeout receipt commitment mismatch for scenario ${scenario.id}`);
        }
        if (timedOut.settlementHash !== scenario.expectedSettlementHash) {
          throw new Error(`Release 3A timeout commitment mismatch for scenario ${scenario.id}`);
        }
        const actualReceiptHash = hashSettlementReceipt(timedOut);
        updatedScenario = {
          ...updatedScenario,
          status: "passed",
          receipt: toReceiptSummary(timedOut, actualReceiptHash),
        };
      }
    }

    const currentVaultBalance = await publicClient.readContract({
      address: manifest.core.vault,
      abi: vaultBalanceAbi,
      functionName: "balanceOfJob",
      args: [scenario.jobId],
    });
    if (
      updatedScenario.status === "passed"
      && (currentVaultBalance as { token: Address }).token !== "0x0000000000000000000000000000000000000000"
    ) {
      throw new Error(`Vault balance for scenario ${scenario.id} was not finalized`);
    }

    scenarioStatuses.push(updatedScenario);
  }

  const expectedFinal = summarizeExpectedFinal({
    report: params.report,
    scenarios: expectedScenarios,
  });
  const currentBalances = {
    client: await readTokenBalance(publicClient, manifest.tokens.mock, clientAddress),
    worker: await readTokenBalance(publicClient, manifest.tokens.mock, workerAddress),
    treasury: await readTokenBalance(publicClient, manifest.tokens.mock, manifest.constructor.treasury),
    vault: await readTokenBalance(publicClient, manifest.tokens.mock, manifest.core.vault),
  } as const;

  const allPassed = scenarioStatuses.every((scenario) => scenario.status === "passed");
  if (allPassed) {
    if (formatBalance(currentBalances.client) !== expectedFinal.client) {
      throw new Error("Client final token balance did not match the recomputed acceptance expectation");
    }
    if (formatBalance(currentBalances.worker) !== expectedFinal.worker) {
      throw new Error("Worker final token balance did not match the recomputed acceptance expectation");
    }
    if (formatBalance(currentBalances.treasury) !== expectedFinal.treasury) {
      throw new Error("Treasury final token balance did not match the recomputed acceptance expectation");
    }
    if (formatBalance(currentBalances.vault) !== expectedFinal.vault) {
      throw new Error("Vault final token balance did not match the recomputed acceptance expectation");
    }

    const outstandingLiability = await publicClient.readContract({
      address: manifest.core.vault,
      abi: vaultBalanceAbi,
      functionName: "outstandingLiability",
      args: [manifest.tokens.mock],
    });
    if (outstandingLiability !== 0n) {
      throw new Error("Vault outstanding liability must be zero after all acceptance scenarios pass");
    }
  }

  const updatedReport: Release3AAcceptanceReport = {
    ...params.report,
    mode: "verify",
    wallets: {
      client: clientAddress,
      worker: workerAddress,
      treasury: manifest.constructor.treasury,
      arbitrator: manifest.constructor.arbitrator,
    },
    balances: {
      ...params.report.balances,
      expectedFinal,
    },
    scenarios: scenarioStatuses,
  };
  await writeAcceptanceReport(
    {
      manifest,
      manifestPath: params.manifestPath,
      outputPath,
      mode: "verify",
      arbitratorMode: params.arbitratorMode,
      publicClient,
      clientWallet,
      workerWallet,
      writeReport: params.writeReport,
    },
    updatedReport,
  );
  return updatedReport;
}

export async function verifyRelease3AAcceptance(
  env: NodeJS.ProcessEnv,
): Promise<Release3AAcceptanceReport> {
  const manifestPath = resolveRelease3AManifestPath(env.PHAROS_RELEASE3A_MANIFEST_PATH);
  const outputPath = resolveRelease3AAcceptanceOutputPath(env.PHAROS_RELEASE3A_ACCEPTANCE_FILE);
  const manifest = readDeploymentManifest(manifestPath);
  const { rpcUrl, chainId } = getPharosAtlanticConfig(env);
  const keys = parseRuntimePrivateKeys(env);
  const { publicClient, clientWallet, workerWallet } = buildRuntimeClients({
    rpcUrl,
    clientPrivateKey: keys.clientPrivateKey,
    workerPrivateKey: keys.workerPrivateKey,
  });
  if ((await publicClient.getChainId()) !== chainId) {
    throw new Error(`Release 3A RPC chain mismatch for acceptance verify: expected ${chainId}`);
  }

  const report = JSON.parse(readFileSync(resolve(outputPath), "utf8")) as Release3AAcceptanceReport;
  return verifyRelease3AAcceptanceWithRuntime({
    manifest,
    manifestPath,
    outputPath,
    mode: "verify",
    arbitratorMode: "contract",
    publicClient,
    clientWallet,
    workerWallet,
    report,
  });
}

export async function runRelease3AAcceptance(
  env: NodeJS.ProcessEnv,
  argv: readonly string[],
): Promise<Release3AAcceptanceReport> {
  const cli = parseRelease3AAcceptanceCli(argv);
  if (cli.mode === "prepare") {
    return prepareRelease3AAcceptance(env, argv);
  }
  return verifyRelease3AAcceptance(env);
}
