import { readFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { resolve } from "node:path";

import { createPublicClient, getAddress, http, type Address } from "viem";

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

const release1 = parseDeploymentManifest(
  JSON.parse(readFileSync(resolve("deployments/atlantic.json"), "utf8")),
);
const release2 = JSON.parse(
  readFileSync(resolve("deployments/atlantic-release2-contracts.json"), "utf8"),
) as {
  admin: Address;
  recorder: Address;
  release1Receipts: Address;
  agents: Address;
  reputation: Address;
};
const { rpcUrl } = getPharosAtlanticConfig(process.env);
const client = createPublicClient({ chain: pharosAtlantic, transport: http(rpcUrl) });
const ownershipAbi = [
  {
    type: "function",
    name: "owner",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
] as const;
const reputationAbi = [
  ...ownershipAbi,
  {
    type: "function",
    name: "recorder",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "receipts",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
] as const;

const [agentsCode, reputationCode, agentsOwner, reputationOwner, recorder, receipts] =
  await Promise.all([
    client.getCode({ address: release2.agents }),
    client.getCode({ address: release2.reputation }),
    client.readContract({
      address: release2.agents,
      abi: ownershipAbi,
      functionName: "owner",
    }),
    client.readContract({
      address: release2.reputation,
      abi: reputationAbi,
      functionName: "owner",
    }),
    client.readContract({
      address: release2.reputation,
      abi: reputationAbi,
      functionName: "recorder",
    }),
    client.readContract({
      address: release2.reputation,
      abi: reputationAbi,
      functionName: "receipts",
    }),
  ]);

if (!agentsCode || !reputationCode) throw new Error("Release 2 contract code missing");
if (getAddress(agentsOwner) !== getAddress(release2.admin)) {
  throw new Error("AgentRegistry owner mismatch");
}
if (getAddress(reputationOwner) !== getAddress(release2.admin)) {
  throw new Error("ReputationRegistry owner mismatch");
}
if (getAddress(recorder) !== getAddress(release2.recorder)) {
  throw new Error("ReputationRegistry recorder mismatch");
}
if (
  getAddress(receipts) !== getAddress(release1.core.receipts) ||
  getAddress(receipts) !== getAddress(release2.release1Receipts)
) {
  throw new Error("ReputationRegistry Release 1 receipt source mismatch");
}

console.log("Release 2 Atlantic contracts verified");
