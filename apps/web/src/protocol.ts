import { createJobIntentTypes, hashJobTerms, hashSettlementReceipt, type JobTerms, type SettlementReceipt } from "@pharos-escrow/protocol";
import { managerAbi, receiptAbi, registryAbi, type ModuleSet } from "@pharos-escrow/sdk";
import { createPublicClient, createWalletClient, http, parseUnits, type Address, type Hash, type WalletClient } from "viem";
import type { DashboardConfig } from "./config";
import { pharosAtlantic } from "./config";

export const erc20Abi = [
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

export const states = ["Draft", "Open", "Assigned", "Funded", "In Progress", "Submitted", "Verifying", "Disputed", "Settled", "Refunded", "Cancelled"];

export function demoTerms(config: DashboardConfig): JobTerms {
  return {
    schema: "pharos.escrow.job.v1",
    jobType: "digital.audit.v1",
    verificationMethod: "content.audit.v1",
    paymentToken: config.token,
    paymentAmount: parseUnits("1000", 18),
    clientBond: parseUnits("50", 18),
    workerBond: parseUnits("25", 18),
    workDeadline: Math.floor(Date.now() / 1000) + 86400,
    challengeDeadlineSeconds: 3600,
    spec: { blobId: "walrus://pharos-demo-audit", contentHash: config.artifactHash, schema: "audit.spec.v1", accessPolicyHash: config.artifactHash },
  };
}

export async function signCreateIntent(walletClient: WalletClient, config: DashboardConfig, client: Address, terms: JobTerms) {
  const publicClient = createPublicClient({ chain: pharosAtlantic, transport: http(config.rpcUrl) });
  const nonce = await publicClient.readContract({ address: config.core.manager, abi: managerAbi, functionName: "createJobNonce", args: [client] });
  const deadline = Math.floor(Date.now() / 1000) + 900;
  const signature = await walletClient.signTypedData({
    account: client,
    domain: { name: "Pharos x402 Escrow Network", version: "1", chainId: config.chainId, verifyingContract: config.core.manager },
    types: createJobIntentTypes,
    primaryType: "CreateJobIntent",
    message: { client, termsHash: hashJobTerms(terms), nonce, deadline: BigInt(deadline) },
  });
  return { nonce, deadline, signature };
}

export async function clientWrite(walletClient: WalletClient, config: DashboardConfig, functionName: "assignDirect" | "fundJob" | "acceptResult", args: readonly unknown[]) {
  const hash = await walletClient.writeContract({ account: walletClient.account!, chain: pharosAtlantic, address: config.core.manager, abi: managerAbi, functionName, args } as never);
  const publicClient = createPublicClient({ chain: pharosAtlantic, transport: http(config.rpcUrl) });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function approveFunding(walletClient: WalletClient, config: DashboardConfig, total: bigint) {
  const hash = await walletClient.writeContract({ account: walletClient.account!, chain: pharosAtlantic, address: config.token, abi: erc20Abi, functionName: "approve", args: [config.core.vault, total] });
  const publicClient = createPublicClient({ chain: pharosAtlantic, transport: http(config.rpcUrl) });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function readJob(config: DashboardConfig, jobId: Hash) {
  const client = createPublicClient({ chain: pharosAtlantic, transport: http(config.rpcUrl) });
  const [job, assignmentAccepted] = await Promise.all([
    client.readContract({ address: config.core.registry, abi: registryAbi, functionName: "getJob", args: [jobId] }),
    client.readContract({ address: config.core.manager, abi: managerAbi, functionName: "assignmentAccepted", args: [jobId] }),
  ]);
  return { job, assignmentAccepted };
}

export async function readReceipt(config: DashboardConfig, jobId: Hash) {
  const client = createPublicClient({ chain: pharosAtlantic, transport: http(config.rpcUrl) });
  const receipt = await client.readContract({ address: config.core.receipts, abi: receiptAbi, functionName: "getReceipt", args: [jobId] });
  const onchainHash = await client.readContract({ address: config.core.receipts, abi: receiptAbi, functionName: "receiptHash", args: [jobId] });
  const normalized: SettlementReceipt = { ...receipt, timestamp: Number(receipt.timestamp) };
  return { receipt: normalized, onchainHash, localHash: hashSettlementReceipt(normalized), verified: onchainHash === hashSettlementReceipt(normalized) };
}

export function moduleSet(config: DashboardConfig): ModuleSet { return config.modules; }
