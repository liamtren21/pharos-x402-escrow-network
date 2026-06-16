import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  createPublicClient,
  getAddress,
  http,
  isAddress,
  type Address,
  type Hash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

import {
  getPharosAtlanticConfig,
  parseDeploymentManifest,
  pharosAtlantic,
} from "../packages/deployment/src/index.js";
import {
  getIgnitionAddressesPath,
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

const account = privateKeyToAccount(privateKey);
const { rpcUrl } = getPharosAtlanticConfig(process.env);
const deploymentId =
  process.env.PHAROS_RELEASE2_DEPLOYMENT_ID ?? "atlantic-release-2-d24c6983";
if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(deploymentId)) {
  throw new Error("PHAROS_RELEASE2_DEPLOYMENT_ID is unsafe");
}

const release1Path = resolve("deployments/atlantic.json");
const release1 = parseDeploymentManifest(
  JSON.parse(readFileSync(release1Path, "utf8")),
);
const parametersFile = join(tmpdir(), `pharos-release2-${process.pid}.json`);

writeFileSync(
  parametersFile,
  JSON.stringify({
    Release2: {
      initialOwner: account.address,
      initialRecorder: account.address,
      receiptRegistry: release1.core.receipts,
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
      "packages/contracts/ignition/modules/Release2.ts",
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
    throw new Error(`Release 2 deployment failed with exit code ${result.status}`);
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
  if (matches.length !== 1 || !isAddress(matches[0][1])) {
    throw new Error(`Expected one deployed ${contractName}, found ${matches.length}`);
  }
  return getAddress(matches[0][1]);
};

const publicClient = createPublicClient({
  chain: pharosAtlantic,
  transport: http(rpcUrl),
});
const deploymentBlock = Number(await publicClient.getBlockNumber());
const receipt = {
  deploymentId,
  deploymentBlock,
  admin: account.address,
  recorder: account.address,
  release1Receipts: release1.core.receipts,
  agents: deployed("AgentRegistry"),
  reputation: deployed("ReputationRegistry"),
};

const receiptPath = resolve("deployments/atlantic-release2-contracts.json");
writeFileAtomic(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(`Wrote Release 2 contract deployment receipt to ${receiptPath}`);
