import { readFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { resolve } from "node:path";

import { hashJobTerms, hashSettlementReceipt, type JobTerms } from "@pharos-escrow/protocol";
import { managerAbi, receiptAbi, registryAbi, type ModuleSet } from "@pharos-escrow/sdk";
import {
  createPublicClient,
  createWalletClient,
  formatUnits,
  getAddress,
  http,
  isHash,
  keccak256,
  parseEventLogs,
  parseUnits,
  toBytes,
  type Hash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

import {
  getPharosAtlanticConfig,
  parseDeploymentManifest,
  pharosAtlantic,
} from "../packages/deployment/src/index.js";

try {
  loadEnvFile(".env");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

const privateKey = process.env.PHAROS_DEPLOYER_PRIVATE_KEY;
if (!privateKey || !isHash(privateKey)) {
  throw new Error("PHAROS_DEPLOYER_PRIVATE_KEY must be configured locally");
}

const manifest = parseDeploymentManifest(JSON.parse(readFileSync(resolve(
  process.env.PHAROS_DEPLOYMENT_FILE ?? "deployments/atlantic.json",
), "utf8")));
const account = privateKeyToAccount(privateKey);
if (account.address.toLowerCase() !== manifest.serviceWallet.toLowerCase()) {
  throw new Error("Configured deployer does not match deployment service wallet");
}

const resultHash = (process.env.PHAROS_EXPECTED_ARTIFACT_HASH ??
  "0x1111111111111111111111111111111111111111111111111111111111111111") as Hash;
if (!isHash(resultHash)) throw new Error("PHAROS_EXPECTED_ARTIFACT_HASH must be bytes32");

const { rpcUrl } = getPharosAtlanticConfig(process.env);
const transport = () => http(rpcUrl, { retryCount: 10, retryDelay: 1_500 });
const publicClient = createPublicClient({
  chain: pharosAtlantic,
  pollingInterval: 10_000,
  transport: transport(),
});
const walletClient = createWalletClient({
  account,
  chain: pharosAtlantic,
  transport: transport(),
});
const pause = (milliseconds = 8_000) =>
  new Promise((resolvePause) => setTimeout(resolvePause, milliseconds));
let transactionNonce = await publicClient.getTransactionCount({
  address: account.address,
  blockTag: "pending",
});

async function waitForReceipt(hash: Hash) {
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      return await publicClient.getTransactionReceipt({ hash });
    } catch {
      await pause(10_000);
    }
  }
  throw new Error(`Transaction receipt was not available for ${hash}`);
}

async function retryRead<T>(operation: () => Promise<T>) {
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    try {
      return await operation();
    } catch {
      await pause(10_000);
    }
  }
  throw new Error("Atlantic read did not succeed before retry limit");
}

async function send(functionName: string, args: readonly unknown[], gas = 1_000_000n) {
  let hash: Hash | undefined;
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      hash = await walletClient.writeContract({
        address: manifest.core.manager,
        abi: managerAbi,
        functionName,
        args,
        gas,
        maxFeePerGas: 1_200_000_000n,
        maxPriorityFeePerGas: 0n,
        nonce: transactionNonce,
      } as never);
      break;
    } catch (error) {
      if (!String(error).includes("cu limit exceeded") || attempt === 10) throw error;
      await pause(attempt * 3_000);
    }
  }
  if (!hash) throw new Error(`Unable to submit ${functionName}`);
  transactionNonce += 1;
  const receipt = await waitForReceipt(hash);
  await pause();
  return { hash, receipt };
}

const block = await publicClient.getBlock();
const terms: JobTerms = {
  schema: "pharos.escrow.job.v1",
  jobType: "digital.audit.v1",
  verificationMethod: "content.audit.v1",
  paymentToken: manifest.tokens.mock,
  paymentAmount: parseUnits("100", 18),
  clientBond: parseUnits("5", 18),
  workerBond: parseUnits("2.5", 18),
  workDeadline: Number(block.timestamp + 86_400n),
  challengeDeadlineSeconds: 3_600,
  spec: {
    blobId: `atlantic-acceptance-${block.number}`,
    contentHash: keccak256(toBytes(`atlantic-acceptance-spec-${block.number}`)),
    schema: "pharos.audit.spec.v1",
    accessPolicyHash: keccak256(toBytes("service-wallet-acceptance")),
  },
};
const nonce = await publicClient.readContract({
  address: manifest.core.manager,
  abi: managerAbi,
  functionName: "createJobNonce",
  args: [account.address],
});
const deadline = Number(block.timestamp + 3_600n);
const signature = await account.signTypedData({
  domain: {
    name: "Pharos x402 Escrow Network",
    version: "1",
    chainId: pharosAtlantic.id,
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
    client: account.address,
    termsHash: hashJobTerms(terms),
    nonce,
    deadline: BigInt(deadline),
  },
});

const created = await send("createJob", [
  { ...terms, workDeadline: BigInt(terms.workDeadline), challengeDeadlineSeconds: BigInt(terms.challengeDeadlineSeconds) },
  account.address,
  nonce,
  BigInt(deadline),
  signature,
], 1_500_000n);
const [createdEvent] = parseEventLogs({
  abi: registryAbi,
  eventName: "JobCreated",
  logs: created.receipt.logs,
}).filter((event) => getAddress(event.address) === getAddress(manifest.core.registry));
if (!createdEvent) throw new Error("Atlantic create transaction did not emit JobCreated");
const jobId = createdEvent.args.jobId;
const modules: ModuleSet = manifest.modules;
const assign = await send("assignDirect", [jobId, account.address, modules]);
const fund = await send("fundJob", [jobId]);
const accept = await send("acceptAssignment", [jobId]);
const start = await send("startWork", [jobId]);
const submit = await send("submitResult", [jobId, resultHash, "0x"]);
const verify = await send("verifyResult", [jobId]);
const settle = await send("acceptResult", [jobId]);
const transactions = {
  create: created.hash,
  assign: assign.hash,
  fund: fund.hash,
  accept: accept.hash,
  start: start.hash,
  submit: submit.hash,
  verify: verify.hash,
  settle: settle.hash,
};
const receipt = await retryRead(() => publicClient.readContract({
  address: manifest.core.receipts,
  abi: receiptAbi,
  functionName: "getReceipt",
  args: [jobId],
}));
await pause();
const onchainReceiptHash = await retryRead(() => publicClient.readContract({
  address: manifest.core.receipts,
  abi: receiptAbi,
  functionName: "receiptHash",
  args: [jobId],
}));
const verified = onchainReceiptHash === hashSettlementReceipt({
  ...receipt,
  timestamp: Number(receipt.timestamp),
});

console.log(JSON.stringify({
  network: manifest.chain.network,
  chainId: manifest.chain.id,
  serviceWallet: account.address,
  jobId,
  jobExplorerUrl: `${manifest.chain.explorerUrl}/address/${manifest.core.manager}`,
  transactions,
  receipt: {
    terminalState: receipt.terminalState,
    paymentAmount: formatUnits(receipt.paymentAmount, 18),
    treasuryFee: formatUnits(receipt.treasuryFee, 18),
    resultHash: receipt.resultHash,
    hashVerified: verified,
  },
}, null, 2));
