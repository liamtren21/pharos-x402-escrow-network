import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  createPublicClient,
  http,
  keccak256,
  toBytes,
  type Address,
  type Hash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

import {
  ATLANTIC_CHAIN_ID,
  ATLANTIC_EXPLORER_URL,
  ATLANTIC_NETWORK,
  ATLANTIC_RPC_URL,
  getPharosAtlanticConfig,
  pharosAtlantic,
  stringifyDeploymentManifest,
  type DeploymentManifest,
} from "../packages/deployment/src/index.js";
import {
  getIgnitionAddressesPath,
  resolveAtlanticDeploymentId,
  writeFileAtomic,
} from "../packages/deployment/src/publishing.js";

try {
  loadEnvFile(".env");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

const privateKey = process.env.PHAROS_DEPLOYER_PRIVATE_KEY as Hash | undefined;
if (!privateKey || !/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
  throw new Error("PHAROS_DEPLOYER_PRIVATE_KEY must be a 32-byte hex private key");
}

const { rpcUrl } = getPharosAtlanticConfig(process.env);
const deploymentId = resolveAtlanticDeploymentId(process.env.PHAROS_DEPLOYMENT_ID);
const account = privateKeyToAccount(privateKey);
const expectedArtifactHash =
  (process.env.PHAROS_EXPECTED_ARTIFACT_HASH as Hash | undefined) ??
  keccak256(toBytes("pharos-atlantic-demo-artifact-v1"));
const parametersFile = join(tmpdir(), `pharos-atlantic-${process.pid}.json`);

writeFileSync(
  parametersFile,
  JSON.stringify({
    ProtocolCore: {
      serviceWallet: account.address,
      expectedArtifactHash,
    },
  }),
);

try {
  const hardhatCli = resolve("node_modules/hardhat/dist/src/cli.js");
  const result = spawnSync(
    process.execPath,
    [
      hardhatCli,
      "--config",
      "packages/contracts/hardhat.config.ts",
      "--network",
      "pharosAtlantic",
      "ignition",
      "deploy",
      "--deployment-id",
      deploymentId,
      "--parameters",
      parametersFile,
      "packages/contracts/ignition/modules/ProtocolCore.ts",
    ],
    {
      env: {
        ...process.env,
        HARDHAT_IGNITION_CONFIRM_DEPLOYMENT: "true",
        PHAROS_ATLANTIC_RPC_URL: rpcUrl,
      },
      stdio: "inherit",
    },
  );
  if (result.status !== 0) {
    throw new Error(`Atlantic Ignition deployment failed with exit code ${result.status}`);
  }
} finally {
  rmSync(parametersFile, { force: true });
}

const ignitionAddressesPath = getIgnitionAddressesPath(
  resolve("packages/contracts"),
  deploymentId,
);
if (!existsSync(ignitionAddressesPath)) {
  throw new Error(`Ignition address output not found: ${ignitionAddressesPath}`);
}

const ignitionAddresses = JSON.parse(
  readFileSync(ignitionAddressesPath, "utf8"),
) as Record<string, Address>;
const deployed = (contractName: string): Address => {
  const matches = Object.entries(ignitionAddresses).filter(([id]) =>
    id.endsWith(`#${contractName}`),
  );
  if (matches.length !== 1) {
    throw new Error(`Expected one deployed ${contractName}, found ${matches.length}`);
  }
  return matches[0][1];
};

const publicClient = createPublicClient({
  chain: pharosAtlantic,
  transport: http(rpcUrl),
});
const manager = deployed("JobManager");
const managerChildrenAbi = [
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
] as const;

const [registry, vault, receipts] = await Promise.all([
  publicClient.readContract({ address: manager, abi: managerChildrenAbi, functionName: "registry" }),
  publicClient.readContract({ address: manager, abi: managerChildrenAbi, functionName: "vault" }),
  publicClient.readContract({ address: manager, abi: managerChildrenAbi, functionName: "receipts" }),
]);

const manifest: DeploymentManifest = {
  chain: {
    network: ATLANTIC_NETWORK,
    id: ATLANTIC_CHAIN_ID,
    name: "Pharos Atlantic",
    rpcUrl: ATLANTIC_RPC_URL,
    explorerUrl: ATLANTIC_EXPLORER_URL,
  },
  serviceWallet: account.address,
  core: { manager, registry, vault, receipts },
  modules: {
    assignment: deployed("DirectHireAssignment"),
    payment: deployed("FixedPayment"),
    verifier: deployed("StaticContentVerifier"),
    dispute: deployed("DesignatedDispute"),
    bond: deployed("FlatBond"),
    fee: deployed("FlatFee"),
  },
  tokens: { mock: deployed("MockERC20") },
};

const manifestPath = resolve("deployments/atlantic.json");
writeFileAtomic(manifestPath, stringifyDeploymentManifest(manifest));
console.log(`Wrote sanitized Atlantic deployment manifest to ${manifestPath}`);
