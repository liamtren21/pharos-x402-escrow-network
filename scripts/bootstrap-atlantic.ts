import { readFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { resolve } from "node:path";

import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  isAddress,
  isHash,
  maxUint256,
  parseUnits,
  type Address,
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
const allowedClientValue = process.env.SERVICE_ALLOWED_CLIENT;
if (!allowedClientValue || !isAddress(allowedClientValue)) {
  throw new Error("SERVICE_ALLOWED_CLIENT must be the MetaMask demo address");
}

const manifest = parseDeploymentManifest(JSON.parse(readFileSync(resolve(
  process.env.PHAROS_DEPLOYMENT_FILE ?? "deployments/atlantic.json",
), "utf8")));
const account = privateKeyToAccount(privateKey as Hash);
if (getAddress(account.address) !== getAddress(manifest.serviceWallet)) {
  throw new Error("Configured deployer does not match deployment service wallet");
}

const { rpcUrl } = getPharosAtlanticConfig(process.env);
const publicClient = createPublicClient({ chain: pharosAtlantic, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain: pharosAtlantic, transport: http(rpcUrl) });
const tokenAbi = [
  { type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ type: "address", name: "account" }, { type: "uint256", name: "amount" }], outputs: [] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ type: "address", name: "spender" }, { type: "uint256", name: "amount" }], outputs: [{ type: "bool" }] },
] as const;

async function write(functionName: "mint" | "approve", args: readonly [Address, bigint]) {
  const hash = await walletClient.writeContract({
    address: manifest.tokens.mock,
    abi: tokenAbi,
    functionName,
    args,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

const allowedClient = getAddress(allowedClientValue);
await write("mint", [account.address, parseUnits("1000", 18)]);
await write("mint", [allowedClient, parseUnits("10000", 18)]);
await write("approve", [manifest.core.vault, maxUint256]);
console.log("Atlantic demo token balances and service vault allowance are ready.");
