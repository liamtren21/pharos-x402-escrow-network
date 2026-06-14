import { existsSync, readFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { resolve } from "node:path";

import {
  createPublicClient,
  getAddress,
  http,
  isHash,
  keccak256,
  toBytes,
  type Address,
  type Hash,
} from "viem";

import {
  getPharosAtlanticConfig,
  parseRelease3ADeploymentManifest,
  pharosAtlantic,
} from "../packages/deployment/src/index.js";

try {
  loadEnvFile(".env");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

const safeDeploymentId = /^[a-zA-Z][a-zA-Z0-9_-]*$/;
const defaultDeploymentId = "atlantic-release-3a";

function resolveDeploymentId(value: string | undefined): string {
  const deploymentId = value ?? defaultDeploymentId;
  if (!safeDeploymentId.test(deploymentId)) {
    throw new Error(
      "PHAROS_RELEASE3_DEPLOYMENT_ID must start with a letter and contain only letters, numbers, dashes, or underscores",
    );
  }
  return deploymentId;
}

function requireManifestPath(value: string | undefined, deploymentId: string): string {
  return resolve(value ?? `deployments/${deploymentId}.json`);
}

function codeHash(code: `0x${string}` | undefined): Hash {
  if (!code || code === "0x") {
    throw new Error("Expected bytecode at deployed address");
  }
  return keccak256(code);
}

async function main(): Promise<void> {
  const deploymentId = resolveDeploymentId(
    process.env.PHAROS_RELEASE3_DEPLOYMENT_ID ?? process.env.PHAROS_DEPLOYMENT_ID,
  );
  const manifestPath = requireManifestPath(process.env.PHAROS_DEPLOYMENT_FILE, deploymentId);
  if (!existsSync(manifestPath)) {
    throw new Error(`Release 3A deployment manifest not found: ${manifestPath}`);
  }

  const manifest = parseRelease3ADeploymentManifest(
    JSON.parse(readFileSync(manifestPath, "utf8")),
  );
  const { chainId, rpcUrl } = getPharosAtlanticConfig(process.env);
  const client = createPublicClient({ chain: pharosAtlantic, transport: http(rpcUrl) });

  const actualChainId = await client.getChainId();
  if (actualChainId !== chainId || actualChainId !== manifest.chain.id) {
    throw new Error(
      `Release 3A manifest chain mismatch: rpc=${actualChainId} manifest=${manifest.chain.id}`,
    );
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
  const disputeAbi = [
    {
      type: "function",
      name: "arbitrator",
      stateMutability: "view",
      inputs: [],
      outputs: [{ type: "address" }],
    },
  ] as const;

  const contractAddresses = {
    arbitrator: manifest.arbitrator,
    manager: manifest.core.manager,
    registry: manifest.core.registry,
    vault: manifest.core.vault,
    receipts: manifest.core.receipts,
    assignment: manifest.modules.assignment,
    payment: manifest.modules.payment,
    verifier: manifest.modules.verifier,
    dispute: manifest.modules.dispute,
    bond: manifest.modules.bond,
    fee: manifest.modules.fee,
    token: manifest.tokens.mock,
  } as const;

  const codes = await Promise.all(
    Object.entries(contractAddresses).map(async ([name, address]) => {
      const code = await client.getCode({ address });
      if (!code || code === "0x") {
        throw new Error(`Missing bytecode at ${name} address ${address}`);
      }
      return [name, code] as const;
    }),
  );
  const codeByName = Object.fromEntries(codes) as Record<string, `0x${string}`>;

  const [
    managerRegistry,
    managerVault,
    managerReceipts,
    managerTreasury,
    disputeArbitrator,
    assignmentType,
    assignmentVersion,
    paymentType,
    paymentVersion,
    verifierType,
    verifierVersion,
    disputeType,
    disputeVersion,
    bondType,
    bondVersion,
    feeType,
    feeVersion,
  ] = await Promise.all([
    client.readContract({
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "registry",
    }),
    client.readContract({
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "vault",
    }),
    client.readContract({
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "receipts",
    }),
    client.readContract({
      address: manifest.core.manager,
      abi: managerAbi,
      functionName: "treasury",
    }),
    client.readContract({
      address: manifest.modules.dispute,
      abi: disputeAbi,
      functionName: "arbitrator",
    }),
    client.readContract({
      address: manifest.modules.assignment,
      abi: moduleAbi,
      functionName: "moduleType",
    }),
    client.readContract({
      address: manifest.modules.assignment,
      abi: moduleAbi,
      functionName: "moduleVersion",
    }),
    client.readContract({
      address: manifest.modules.payment,
      abi: moduleAbi,
      functionName: "moduleType",
    }),
    client.readContract({
      address: manifest.modules.payment,
      abi: moduleAbi,
      functionName: "moduleVersion",
    }),
    client.readContract({
      address: manifest.modules.verifier,
      abi: moduleAbi,
      functionName: "moduleType",
    }),
    client.readContract({
      address: manifest.modules.verifier,
      abi: moduleAbi,
      functionName: "moduleVersion",
    }),
    client.readContract({
      address: manifest.modules.dispute,
      abi: moduleAbi,
      functionName: "moduleType",
    }),
    client.readContract({
      address: manifest.modules.dispute,
      abi: moduleAbi,
      functionName: "moduleVersion",
    }),
    client.readContract({
      address: manifest.modules.bond,
      abi: moduleAbi,
      functionName: "moduleType",
    }),
    client.readContract({
      address: manifest.modules.bond,
      abi: moduleAbi,
      functionName: "moduleVersion",
    }),
    client.readContract({
      address: manifest.modules.fee,
      abi: moduleAbi,
      functionName: "moduleType",
    }),
    client.readContract({
      address: manifest.modules.fee,
      abi: moduleAbi,
      functionName: "moduleVersion",
    }),
  ]);

  if (getAddress(managerRegistry) !== getAddress(manifest.core.registry)) {
    throw new Error("JobManager registry mismatch");
  }
  if (getAddress(managerVault) !== getAddress(manifest.core.vault)) {
    throw new Error("JobManager vault mismatch");
  }
  if (getAddress(managerReceipts) !== getAddress(manifest.core.receipts)) {
    throw new Error("JobManager receipts mismatch");
  }
  if (getAddress(managerTreasury) !== getAddress(manifest.treasury)) {
    throw new Error("JobManager treasury mismatch");
  }
  if (getAddress(disputeArbitrator) !== getAddress(manifest.arbitrator)) {
    throw new Error("MultisigDispute arbitrator mismatch");
  }

  const expectedTypes = {
    assignment: keccak256(toBytes("PHAROS_ASSIGNMENT_DIRECT_HIRE")),
    payment: keccak256(toBytes("PHAROS_PAYMENT_FIXED")),
    verifier: keccak256(toBytes("PHAROS_VERIFIER_STATIC_CONTENT")),
    dispute: keccak256(toBytes("PHAROS_DISPUTE_DESIGNATED")),
    bond: keccak256(toBytes("PHAROS_BOND_FLAT")),
    fee: keccak256(toBytes("PHAROS_FEE_FLAT")),
  } as const;

  const moduleVersion = 1;
  const actualModules = {
    assignment: { type: assignmentType, version: Number(assignmentVersion) },
    payment: { type: paymentType, version: Number(paymentVersion) },
    verifier: { type: verifierType, version: Number(verifierVersion) },
    dispute: { type: disputeType, version: Number(disputeVersion) },
    bond: { type: bondType, version: Number(bondVersion) },
    fee: { type: feeType, version: Number(feeVersion) },
  } as const;
  for (const [name, actual] of Object.entries(actualModules) as [
    keyof typeof actualModules,
    { type: Hash; version: number },
  ][]) {
    if (actual.type !== expectedTypes[name]) {
      throw new Error(`Release 3A ${name} module type mismatch`);
    }
    if (actual.version !== moduleVersion) {
      throw new Error(`Release 3A ${name} module version mismatch`);
    }
  }

  if (manifest.bytecodeHashes) {
    if (codeHash(codeByName.arbitrator) !== manifest.bytecodeHashes.arbitrator) {
      throw new Error("Multisig arbitrator bytecode hash mismatch");
    }
    if (codeHash(codeByName.manager) !== manifest.bytecodeHashes.core.manager) {
      throw new Error("JobManager bytecode hash mismatch");
    }
    if (codeHash(codeByName.registry) !== manifest.bytecodeHashes.core.registry) {
      throw new Error("JobRegistry bytecode hash mismatch");
    }
    if (codeHash(codeByName.vault) !== manifest.bytecodeHashes.core.vault) {
      throw new Error("EscrowVault bytecode hash mismatch");
    }
    if (codeHash(codeByName.receipts) !== manifest.bytecodeHashes.core.receipts) {
      throw new Error("ReceiptRegistry bytecode hash mismatch");
    }
    if (codeHash(codeByName.assignment) !== manifest.bytecodeHashes.modules.assignment) {
      throw new Error("DirectHireAssignment bytecode hash mismatch");
    }
    if (codeHash(codeByName.payment) !== manifest.bytecodeHashes.modules.payment) {
      throw new Error("FixedPayment bytecode hash mismatch");
    }
    if (codeHash(codeByName.verifier) !== manifest.bytecodeHashes.modules.verifier) {
      throw new Error("StaticContentVerifier bytecode hash mismatch");
    }
    if (codeHash(codeByName.dispute) !== manifest.bytecodeHashes.modules.dispute) {
      throw new Error("MultisigDispute bytecode hash mismatch");
    }
    if (codeHash(codeByName.bond) !== manifest.bytecodeHashes.modules.bond) {
      throw new Error("FlatBond bytecode hash mismatch");
    }
    if (codeHash(codeByName.fee) !== manifest.bytecodeHashes.modules.fee) {
      throw new Error("FlatFee bytecode hash mismatch");
    }
    if (codeHash(codeByName.token) !== manifest.bytecodeHashes.tokens.mock) {
      throw new Error("MockERC20 bytecode hash mismatch");
    }
  }

  if (manifest.deploymentTxHashes) {
    const managerReceipt = await client.getTransactionReceipt({
      hash: manifest.deploymentTxHashes.core.manager,
    });
    if (
      !managerReceipt.contractAddress
      || getAddress(managerReceipt.contractAddress) !== getAddress(manifest.core.manager)
    ) {
      throw new Error("JobManager deployment transaction mismatch");
    }

    const deploymentTxChecks = [
      ["assignment", manifest.modules.assignment, manifest.deploymentTxHashes.modules.assignment],
      ["payment", manifest.modules.payment, manifest.deploymentTxHashes.modules.payment],
      ["verifier", manifest.modules.verifier, manifest.deploymentTxHashes.modules.verifier],
      ["dispute", manifest.modules.dispute, manifest.deploymentTxHashes.modules.dispute],
      ["bond", manifest.modules.bond, manifest.deploymentTxHashes.modules.bond],
      ["fee", manifest.modules.fee, manifest.deploymentTxHashes.modules.fee],
      ["token", manifest.tokens.mock, manifest.deploymentTxHashes.tokens.mock],
    ] as const;

    for (const [name, address, hash] of deploymentTxChecks) {
      const receipt = await client.getTransactionReceipt({ hash });
      if (!receipt.contractAddress || getAddress(receipt.contractAddress) !== getAddress(address)) {
        throw new Error(`Release 3A ${name} deployment transaction mismatch`);
      }
    }
  }

  console.log("Release 3A Atlantic contracts verified");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
