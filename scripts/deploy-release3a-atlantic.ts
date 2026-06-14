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
  isHash,
  keccak256,
  toBytes,
  zeroAddress,
  type Address,
  type Hash,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

import {
  ATLANTIC_CHAIN_ID,
  ATLANTIC_EXPLORER_URL,
  ATLANTIC_NETWORK,
  ATLANTIC_RPC_URL,
  getPharosAtlanticConfig,
  parseRelease3ADeploymentManifest,
  pharosAtlantic,
  resolveRelease3AManifestPath,
  stringifyRelease3ADeploymentManifest,
  type Release3ADeploymentManifest,
} from "../packages/deployment/src/index.js";
import { getIgnitionAddressesPath, writeFileAtomic } from "../packages/deployment/src/publishing.js";

try {
  loadEnvFile(".env");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

const safeDeploymentId = /^[a-zA-Z][a-zA-Z0-9_-]*$/;
const defaultDeploymentId = "atlantic-release-3a";
const zeroHash = "0x0000000000000000000000000000000000000000000000000000000000000000";
const clientBondBps = 500;
const workerBondBps = 250;

function resolveDeploymentId(value: string | undefined): string {
  const deploymentId = value ?? defaultDeploymentId;
  if (!safeDeploymentId.test(deploymentId)) {
    throw new Error(
      "PHAROS_RELEASE3_DEPLOYMENT_ID must start with a letter and contain only letters, numbers, dashes, or underscores",
    );
  }
  return deploymentId;
}

function requirePrivateKey(value: string | undefined): Hash {
  if (!value || !/^0x[0-9a-fA-F]{64}$/.test(value) || value === zeroHash) {
    throw new Error("PHAROS_DEPLOYER_PRIVATE_KEY must be a 32-byte hex private key");
  }
  return value as Hash;
}

function requirePublicAddress(name: string, value: string | undefined): Address {
  if (!value || !isAddress(value) || value === zeroAddress) {
    throw new Error(`${name} must be a non-zero EVM address`);
  }
  return getAddress(value);
}

function requireHash(name: string, value: string | undefined): Hash {
  if (!value || !isHash(value) || value === zeroHash) {
    throw new Error(`${name} must be a non-zero bytes32 hash`);
  }
  return value as Hash;
}

function requireDeploymentAddress(
  addresses: Record<string, Address>,
  contractName: string,
): Address {
  const matches = Object.entries(addresses).filter(([futureId]) =>
    futureId.endsWith(`#${contractName}`),
  );
  if (matches.length !== 1 || !isAddress(matches[0][1])) {
    throw new Error(`Expected one deployed ${contractName}, found ${matches.length}`);
  }
  return getAddress(matches[0][1]);
}

function requireTxHash(
  transactionHashes: Record<string, Hash>,
  contractName: string,
): Hash {
  const matches = Object.entries(transactionHashes).filter(([futureId]) =>
    futureId.endsWith(`#${contractName}`),
  );
  if (matches.length !== 1 || !isHash(matches[0][1])) {
    throw new Error(`Expected one deployment transaction hash for ${contractName}`);
  }
  return matches[0][1];
}

function codeHash(code: Hex | undefined, contractName: string): Hash {
  if (!code || code === "0x") {
    throw new Error(`Missing bytecode for ${contractName}`);
  }
  return keccak256(code);
}

async function main(): Promise<void> {
  const privateKey = requirePrivateKey(process.env.PHAROS_DEPLOYER_PRIVATE_KEY);
  const account = privateKeyToAccount(privateKey);
  const treasury = requirePublicAddress(
    "PHAROS_RELEASE3_TREASURY_ADDRESS",
    process.env.PHAROS_RELEASE3_TREASURY_ADDRESS,
  );
  const arbitrator = requirePublicAddress(
    "PHAROS_RELEASE3_MULTISIG_ADDRESS",
    process.env.PHAROS_RELEASE3_MULTISIG_ADDRESS,
  );
  const worker = requirePublicAddress(
    "PHAROS_RELEASE3_WORKER_ADDRESS",
    process.env.PHAROS_RELEASE3_WORKER_ADDRESS,
  );
  const expectedResultHash = requireHash(
    "PHAROS_EXPECTED_ARTIFACT_HASH",
    process.env.PHAROS_EXPECTED_ARTIFACT_HASH,
  );
  const deploymentId = resolveDeploymentId(
    process.env.PHAROS_RELEASE3_DEPLOYMENT_ID ?? process.env.PHAROS_DEPLOYMENT_ID,
  );
  const { rpcUrl } = getPharosAtlanticConfig(process.env);
  const publicClient = createPublicClient({
    chain: pharosAtlantic,
    transport: http(rpcUrl),
  });

  const multisigCode = await publicClient.getBytecode({ address: arbitrator });
  if (!multisigCode || multisigCode === "0x") {
    throw new Error("PHAROS_RELEASE3_MULTISIG_ADDRESS must already have bytecode");
  }

  const parametersFile = join(tmpdir(), `pharos-release3a-${process.pid}.json`);
  writeFileSync(
    parametersFile,
    JSON.stringify(
      {
        Release3A: {
          treasury,
          arbitrator,
          worker,
          expectedResultHash,
        },
      },
      null,
      2,
    ),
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
        "packages/contracts/ignition/modules/Release3A.ts",
      ],
      {
        env: {
          ...process.env,
          PHAROS_ATLANTIC_RPC_URL: rpcUrl,
          PHAROS_DEPLOYER_PRIVATE_KEY: privateKey,
        },
        stdio: "inherit",
      },
    );
    if (result.status !== 0) {
      throw new Error(`Release 3A deployment failed with exit code ${result.status}`);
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
  const transactionLogPath = resolve(
    "packages/contracts/ignition/deployments",
    deploymentId,
    "journal.jsonl",
  );
  const transactionHashes = new Map<string, Hash>();
  for (const line of readFileSync(transactionLogPath, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const entry = JSON.parse(line) as { futureId?: string; hash?: string; type?: string };
    if (entry.type === "TRANSACTION_CONFIRM" && entry.futureId && entry.hash && isHash(entry.hash)) {
      transactionHashes.set(entry.futureId, entry.hash);
    }
  }
  const deploymentHashes = Object.fromEntries(transactionHashes);

  const manager = requireDeploymentAddress(ignitionAddresses, "JobManager");
  const assignment = requireDeploymentAddress(ignitionAddresses, "DirectHireAssignment");
  const payment = requireDeploymentAddress(ignitionAddresses, "FixedPayment");
  const verifier = requireDeploymentAddress(ignitionAddresses, "StaticContentVerifier");
  const dispute = requireDeploymentAddress(ignitionAddresses, "MultisigDispute");
  const bond = requireDeploymentAddress(ignitionAddresses, "FlatBond");
  const fee = requireDeploymentAddress(ignitionAddresses, "FlatFee");
  const token = requireDeploymentAddress(ignitionAddresses, "MockERC20");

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
  ] as const;
  const arbitratorAbi = [
    {
      type: "function",
      name: "arbitrator",
      stateMutability: "view",
      inputs: [],
      outputs: [{ type: "address" }],
    },
  ] as const;

  const [
    managerCode,
    assignmentCode,
    paymentCode,
    verifierCode,
    disputeCode,
    bondCode,
    feeCode,
    tokenCode,
    registryAddress,
    vaultAddress,
    receiptsAddress,
    disputeArbitrator,
  ] = await Promise.all([
    publicClient.getCode({ address: manager }),
    publicClient.getCode({ address: assignment }),
    publicClient.getCode({ address: payment }),
    publicClient.getCode({ address: verifier }),
    publicClient.getCode({ address: dispute }),
    publicClient.getCode({ address: bond }),
    publicClient.getCode({ address: fee }),
    publicClient.getCode({ address: token }),
    publicClient.readContract({
      address: manager,
      abi: managerAbi,
      functionName: "registry",
    }),
    publicClient.readContract({
      address: manager,
      abi: managerAbi,
      functionName: "vault",
    }),
    publicClient.readContract({
      address: manager,
      abi: managerAbi,
      functionName: "receipts",
    }),
    publicClient.readContract({
      address: dispute,
      abi: arbitratorAbi,
      functionName: "arbitrator",
    }),
  ]);
  const [registryCode, vaultCode, receiptsCode] = await Promise.all([
    publicClient.getCode({ address: registryAddress }),
    publicClient.getCode({ address: vaultAddress }),
    publicClient.getCode({ address: receiptsAddress }),
  ]);

  const manifest: Release3ADeploymentManifest = {
    chain: {
      network: ATLANTIC_NETWORK,
      id: ATLANTIC_CHAIN_ID,
      name: "Pharos Atlantic",
      rpcUrl: ATLANTIC_RPC_URL,
      explorerUrl: ATLANTIC_EXPLORER_URL,
    },
    deploymentId,
    deploymentBlock: Number(await publicClient.getBlockNumber()),
    deployer: account.address,
    serviceWallet: account.address,
    constructor: {
      treasury,
      arbitrator: getAddress(disputeArbitrator),
      selectedWorker: worker,
      expectedArtifactHash: expectedResultHash,
      clientBondBps,
      workerBondBps,
    },
    core: {
      manager,
      registry: getAddress(registryAddress),
      vault: getAddress(vaultAddress),
      receipts: getAddress(receiptsAddress),
    },
    modules: {
      assignment,
      payment,
      verifier,
      dispute,
      bond,
      fee,
    },
    tokens: {
      mock: token,
    },
    bytecodeHashes: {
      arbitrator: codeHash(multisigCode, "PHAROS_RELEASE3_MULTISIG_ADDRESS"),
      core: {
        manager: codeHash(managerCode, "JobManager"),
        registry: codeHash(registryCode, "JobRegistry"),
        vault: codeHash(vaultCode, "EscrowVault"),
        receipts: codeHash(receiptsCode, "ReceiptRegistry"),
      },
      modules: {
        assignment: codeHash(assignmentCode, "DirectHireAssignment"),
        payment: codeHash(paymentCode, "FixedPayment"),
        verifier: codeHash(verifierCode, "StaticContentVerifier"),
        dispute: codeHash(disputeCode, "MultisigDispute"),
        bond: codeHash(bondCode, "FlatBond"),
        fee: codeHash(feeCode, "FlatFee"),
      },
      tokens: {
        mock: codeHash(tokenCode, "MockERC20"),
      },
    },
    deploymentTxHashes: {
      core: {
        manager: requireTxHash(deploymentHashes, "JobManager"),
      },
      modules: {
        assignment: requireTxHash(deploymentHashes, "DirectHireAssignment"),
        payment: requireTxHash(deploymentHashes, "FixedPayment"),
        verifier: requireTxHash(deploymentHashes, "StaticContentVerifier"),
        dispute: requireTxHash(deploymentHashes, "MultisigDispute"),
        bond: requireTxHash(deploymentHashes, "FlatBond"),
        fee: requireTxHash(deploymentHashes, "FlatFee"),
      },
      tokens: {
        mock: requireTxHash(deploymentHashes, "MockERC20"),
      },
    },
  };

  const manifestPath = resolveRelease3AManifestPath(process.env.PHAROS_RELEASE3_MANIFEST_PATH);
  const outputPath = resolve(manifestPath);
  writeFileAtomic(outputPath, stringifyRelease3ADeploymentManifest(manifest));
  parseRelease3ADeploymentManifest(JSON.parse(readFileSync(outputPath, "utf8")));
  console.log(`Wrote Release 3A Atlantic deployment manifest to ${manifestPath}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
