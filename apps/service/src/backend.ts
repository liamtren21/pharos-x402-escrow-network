import type { CanonicalCreateJobInput, ServiceBackend, ServiceJob } from "./actions.js";
import type { ServiceConfig } from "./config.js";
import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  parseEventLogs,
  type Address,
  type Hash,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const managerAbi = [
  { type: "function", name: "createJob", stateMutability: "nonpayable", inputs: [
    { name: "canonicalTerms", type: "tuple", components: [
      { name: "schema", type: "string" }, { name: "jobType", type: "string" },
      { name: "verificationMethod", type: "string" }, { name: "paymentToken", type: "address" },
      { name: "paymentAmount", type: "uint256" }, { name: "clientBond", type: "uint256" },
      { name: "workerBond", type: "uint256" }, { name: "workDeadline", type: "uint64" },
      { name: "challengeDeadlineSeconds", type: "uint64" },
      { name: "spec", type: "tuple", components: [
        { name: "blobId", type: "string" }, { name: "contentHash", type: "bytes32" },
        { name: "schema", type: "string" }, { name: "accessPolicyHash", type: "bytes32" },
      ] },
    ] },
    { name: "client", type: "address" }, { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint64" }, { name: "signature", type: "bytes" },
  ], outputs: [{ name: "jobId", type: "bytes32" }] },
  ...["acceptAssignment", "startWork", "verifyResult"].map((name) => ({
    type: "function" as const, name, stateMutability: "nonpayable" as const,
    inputs: [{ name: "jobId", type: "bytes32" }], outputs: name === "verifyResult" ? [{ type: "bool" }] : [],
  })),
  { type: "function", name: "submitResult", stateMutability: "nonpayable", inputs: [
    { name: "jobId", type: "bytes32" }, { name: "resultHash", type: "bytes32" }, { name: "proof", type: "bytes" },
  ], outputs: [] },
  { type: "function", name: "assignmentAccepted", stateMutability: "view", inputs: [{ name: "jobId", type: "bytes32" }], outputs: [{ type: "bool" }] },
] as const;

const registryAbi = [
  { type: "event", name: "JobCreated", inputs: [
    { name: "jobId", type: "bytes32", indexed: true }, { name: "client", type: "address", indexed: true },
    { name: "termsHash", type: "bytes32", indexed: true },
  ] },
  { type: "function", name: "getJob", stateMutability: "view", inputs: [{ name: "jobId", type: "bytes32" }], outputs: [{
    type: "tuple", components: [
      { name: "client", type: "address" }, { name: "worker", type: "address" }, { name: "state", type: "uint8" },
      { name: "terms", type: "tuple", components: [
        { name: "termsHash", type: "bytes32" }, { name: "jobTypeHash", type: "bytes32" },
        { name: "verificationMethodHash", type: "bytes32" }, { name: "paymentToken", type: "address" },
        { name: "paymentAmount", type: "uint256" }, { name: "clientBond", type: "uint256" },
        { name: "workerBond", type: "uint256" }, { name: "workDeadline", type: "uint64" },
        { name: "challengeDeadlineSeconds", type: "uint64" }, { name: "specHash", type: "bytes32" },
      ] },
      { name: "modules", type: "tuple", components: [
        { name: "assignment", type: "address" }, { name: "payment", type: "address" },
        { name: "verifier", type: "address" }, { name: "dispute", type: "address" },
        { name: "bond", type: "address" }, { name: "fee", type: "address" },
      ] },
      { name: "modulesFrozen", type: "bool" },
    ],
  }] },
] as const;

const verifierAbi = [{ type: "function", name: "expectedArtifactHash", stateMutability: "view", inputs: [], outputs: [{ type: "bytes32" }] }] as const;

export function createTransactionQueue() {
  let tail = Promise.resolve();
  return function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = tail.then(operation, operation);
    tail = result.then(() => undefined, () => undefined);
    return result;
  };
}

export function createViemBackend(config: ServiceConfig, privateKey: Hash): ServiceBackend {
  const account = privateKeyToAccount(privateKey);
  const chain = {
    id: config.chainId,
    name: "Pharos Atlantic",
    nativeCurrency: { name: "Pharos", symbol: "PHRS", decimals: 18 },
    rpcUrls: { default: { http: [config.rpcUrl] } },
  } as const;
  const publicClient = createPublicClient({ chain, transport: http(config.rpcUrl) });
  const walletClient = createWalletClient({ account, chain, transport: http(config.rpcUrl) });

  const enqueue = createTransactionQueue();
  const write = (functionName: "acceptAssignment" | "startWork" | "submitResult" | "verifyResult", args: readonly unknown[]) => enqueue(async () => {
    const hash = await walletClient.writeContract({ address: config.manager, abi: managerAbi, functionName, args } as never);
    await publicClient.waitForTransactionReceipt({ hash });
    return hash;
  });

  return {
    async assertReady() {
      if (await publicClient.getChainId() !== config.chainId) throw new Error("RPC chain does not match configured Atlantic chain");
      const expected = await publicClient.readContract({ address: config.modules.verifier, abi: verifierAbi, functionName: "expectedArtifactHash" });
      if (expected !== config.expectedArtifactHash) throw new Error("Configured artifact hash does not match deployed verifier");
    },
    getBalance: () => publicClient.getBalance({ address: config.serviceWallet }),
    async getJob(jobId): Promise<ServiceJob> {
      const job = await publicClient.readContract({ address: config.registry, abi: registryAbi, functionName: "getJob", args: [jobId] });
      return {
        client: job.client,
        worker: job.worker,
        state: job.state,
        modulesFrozen: job.modulesFrozen,
        modules: job.modules,
        workDeadline: Number(job.terms.workDeadline),
      };
    },
    getAssignmentAccepted: (jobId) => publicClient.readContract({ address: config.manager, abi: managerAbi, functionName: "assignmentAccepted", args: [jobId] }),
    create: (input: CanonicalCreateJobInput) => enqueue(async () => {
      const canonicalTerms = { ...input.terms, workDeadline: BigInt(input.terms.workDeadline), challengeDeadlineSeconds: BigInt(input.terms.challengeDeadlineSeconds) };
      const hash = await walletClient.writeContract({ address: config.manager, abi: managerAbi, functionName: "createJob", args: [canonicalTerms, input.client, input.nonce, BigInt(input.deadline), input.signature] });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const [event] = parseEventLogs({ abi: registryAbi, eventName: "JobCreated", logs: receipt.logs })
        .filter((log) => getAddress(log.address) === getAddress(config.registry));
      if (!event) throw new Error("Configured registry did not emit JobCreated");
      return event.args.jobId;
    }),
    accept: (jobId) => write("acceptAssignment", [jobId]),
    start: (jobId) => write("startWork", [jobId]),
    submit: (jobId, artifactHash) => write("submitResult", [jobId, artifactHash, "0x" as Hex]),
    verify: (jobId) => write("verifyResult", [jobId]),
  };
}
