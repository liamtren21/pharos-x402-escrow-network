import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  createPublicClient,
  formatEther,
  http,
  keccak256,
  toBytes,
  type Address,
} from "viem";

import {
  ATLANTIC_CHAIN_ID,
  getPharosAtlanticConfig,
  parseDeploymentManifest,
  pharosAtlantic,
} from "../packages/deployment/src/index.js";

const manifestPath = resolve(
  process.env.PHAROS_DEPLOYMENT_FILE ?? "deployments/atlantic.json",
);
const manifest = parseDeploymentManifest(
  JSON.parse(readFileSync(manifestPath, "utf8")),
);
const { rpcUrl } = getPharosAtlanticConfig(process.env);
const publicClient = createPublicClient({
  chain: pharosAtlantic,
  transport: http(rpcUrl),
});

const chainId = await publicClient.getChainId();
if (chainId !== ATLANTIC_CHAIN_ID) {
  throw new Error(`Wrong chain ID: expected ${ATLANTIC_CHAIN_ID}, received ${chainId}`);
}

const namedAddresses: Record<string, Address> = {
  serviceWallet: manifest.serviceWallet,
  ...manifest.core,
  ...manifest.modules,
  ...manifest.tokens,
};
for (const [name, address] of Object.entries(namedAddresses)) {
  if (name === "serviceWallet") continue;
  const bytecode = await publicClient.getBytecode({ address });
  if (!bytecode || bytecode === "0x") {
    throw new Error(`${name} has no bytecode at ${address}`);
  }
}

const managerAbi = [
  {
    type: "function",
    name: "registry",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "vault",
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
  {
    type: "function",
    name: "treasury",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
] as const;

for (const child of ["registry", "vault", "receipts"] as const) {
  const actual = await publicClient.readContract({
    address: manifest.core.manager,
    abi: managerAbi,
    functionName: child,
  });
  if (actual.toLowerCase() !== manifest.core[child].toLowerCase()) {
    throw new Error(`JobManager ${child} does not match the manifest`);
  }
}
const treasury = await publicClient.readContract({
  address: manifest.core.manager,
  abi: managerAbi,
  functionName: "treasury",
});
if (treasury.toLowerCase() !== manifest.serviceWallet.toLowerCase()) {
  throw new Error("JobManager treasury does not match serviceWallet");
}

const selectedWorker = await publicClient.readContract({
  address: manifest.modules.assignment,
  abi: [
    {
      type: "function",
      name: "selectedWorker",
      stateMutability: "view",
      inputs: [],
      outputs: [{ type: "address" }],
    },
  ],
  functionName: "selectedWorker",
});
if (selectedWorker.toLowerCase() !== manifest.serviceWallet.toLowerCase()) {
  throw new Error("DirectHireAssignment worker does not match serviceWallet");
}

const moduleAbi = [
  {
    type: "function",
    name: "moduleType",
    stateMutability: "pure",
    inputs: [],
    outputs: [{ type: "bytes32" }],
  },
  {
    type: "function",
    name: "moduleVersion",
    stateMutability: "pure",
    inputs: [],
    outputs: [{ type: "uint32" }],
  },
] as const;
const expectedModuleTypes = {
  assignment: "PHAROS_ASSIGNMENT_DIRECT_HIRE",
  payment: "PHAROS_PAYMENT_FIXED",
  verifier: "PHAROS_VERIFIER_STATIC_CONTENT",
  dispute: "PHAROS_DISPUTE_DESIGNATED",
  bond: "PHAROS_BOND_FLAT",
  fee: "PHAROS_FEE_FLAT",
} as const;

for (const [name, label] of Object.entries(expectedModuleTypes) as [
  keyof typeof expectedModuleTypes,
  string,
][]) {
  const address = manifest.modules[name];
  const [moduleType, moduleVersion] = await Promise.all([
    publicClient.readContract({ address, abi: moduleAbi, functionName: "moduleType" }),
    publicClient.readContract({ address, abi: moduleAbi, functionName: "moduleVersion" }),
  ]);
  if (moduleType !== keccak256(toBytes(label)) || moduleVersion !== 1) {
    throw new Error(`${name} has an unsupported module type or version`);
  }
}

const serviceBalance = await publicClient.getBalance({ address: manifest.serviceWallet });
if (serviceBalance === 0n) {
  throw new Error("Service wallet has no PHRS balance");
}
console.log(
  `Atlantic deployment verified. Service balance: ${formatEther(serviceBalance)} PHRS`,
);
