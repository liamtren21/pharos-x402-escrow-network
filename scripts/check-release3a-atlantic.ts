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
  mapRpcSequentially,
  retryRateLimitedRpc,
  resolveRelease3AManifestPath,
} from "../packages/deployment/src/index.js";

try {
  loadEnvFile(".env");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

function codeHash(code: `0x${string}` | undefined): Hash {
  if (!code || code === "0x") {
    throw new Error("Expected bytecode at deployed address");
  }
  return keccak256(code);
}

async function main(): Promise<void> {
  const manifestPath = resolveRelease3AManifestPath(process.env.PHAROS_RELEASE3_MANIFEST_PATH);
  const manifestFilePath = resolve(manifestPath);
  if (!existsSync(manifestFilePath)) {
    throw new Error(`Release 3A deployment manifest not found: ${manifestPath}`);
  }

  const manifest = parseRelease3ADeploymentManifest(
    JSON.parse(readFileSync(manifestFilePath, "utf8")),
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
  const assignmentAbi = [
    {
      type: "function",
      name: "selectedWorker",
      stateMutability: "view",
      inputs: [],
      outputs: [{ type: "address" }],
    },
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
  const verifierAbi = [
    {
      type: "function",
      name: "expectedArtifactHash",
      stateMutability: "view",
      inputs: [],
      outputs: [{ type: "bytes32" }],
    },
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
  const bondAbi = [
    {
      type: "function",
      name: "clientBondBps",
      stateMutability: "view",
      inputs: [],
      outputs: [{ type: "uint16" }],
    },
    {
      type: "function",
      name: "workerBondBps",
      stateMutability: "view",
      inputs: [],
      outputs: [{ type: "uint16" }],
    },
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
    arbitrator: manifest.constructor.arbitrator,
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

  const codes = await mapRpcSequentially(
    Object.entries(contractAddresses),
    async ([name, address]) => {
      const code = await retryRateLimitedRpc(() => client.getCode({ address }));
      if (!code || code === "0x") {
        throw new Error(`Missing bytecode at ${name} address ${address}`);
      }
      return [name, code] as const;
    },
  );
  const codeByName = Object.fromEntries(codes) as Record<string, `0x${string}`>;

  const contractReads = await mapRpcSequentially(
    [
      () =>
        client.readContract({
          address: manifest.core.manager,
          abi: managerAbi,
          functionName: "registry",
        }),
      () =>
        client.readContract({
          address: manifest.core.manager,
          abi: managerAbi,
          functionName: "vault",
        }),
      () =>
        client.readContract({
          address: manifest.core.manager,
          abi: managerAbi,
          functionName: "receipts",
        }),
      () =>
        client.readContract({
          address: manifest.core.manager,
          abi: managerAbi,
          functionName: "treasury",
        }),
      () =>
        client.readContract({
          address: manifest.modules.dispute,
          abi: disputeAbi,
          functionName: "arbitrator",
        }),
      () =>
        client.readContract({
          address: manifest.modules.assignment,
          abi: assignmentAbi,
          functionName: "selectedWorker",
        }),
      () =>
        client.readContract({
          address: manifest.modules.verifier,
          abi: verifierAbi,
          functionName: "expectedArtifactHash",
        }),
      () =>
        client.readContract({
          address: manifest.modules.bond,
          abi: bondAbi,
          functionName: "clientBondBps",
        }),
      () =>
        client.readContract({
          address: manifest.modules.bond,
          abi: bondAbi,
          functionName: "workerBondBps",
        }),
      () =>
        client.readContract({
          address: manifest.modules.assignment,
          abi: assignmentAbi,
          functionName: "moduleType",
        }),
      () =>
        client.readContract({
          address: manifest.modules.assignment,
          abi: assignmentAbi,
          functionName: "moduleVersion",
        }),
      () =>
        client.readContract({
          address: manifest.modules.payment,
          abi: moduleAbi,
          functionName: "moduleType",
        }),
      () =>
        client.readContract({
          address: manifest.modules.payment,
          abi: moduleAbi,
          functionName: "moduleVersion",
        }),
      () =>
        client.readContract({
          address: manifest.modules.verifier,
          abi: verifierAbi,
          functionName: "moduleType",
        }),
      () =>
        client.readContract({
          address: manifest.modules.verifier,
          abi: verifierAbi,
          functionName: "moduleVersion",
        }),
      () =>
        client.readContract({
          address: manifest.modules.dispute,
          abi: moduleAbi,
          functionName: "moduleType",
        }),
      () =>
        client.readContract({
          address: manifest.modules.dispute,
          abi: moduleAbi,
          functionName: "moduleVersion",
        }),
      () =>
        client.readContract({
          address: manifest.modules.bond,
          abi: bondAbi,
          functionName: "moduleType",
        }),
      () =>
        client.readContract({
          address: manifest.modules.bond,
          abi: bondAbi,
          functionName: "moduleVersion",
        }),
      () =>
        client.readContract({
          address: manifest.modules.fee,
          abi: moduleAbi,
          functionName: "moduleType",
        }),
      () =>
        client.readContract({
          address: manifest.modules.fee,
          abi: moduleAbi,
          functionName: "moduleVersion",
        }),
    ],
    (read) => retryRateLimitedRpc(read),
  );
  const [
    managerRegistry,
    managerVault,
    managerReceipts,
    managerTreasury,
    disputeArbitrator,
    assignmentWorker,
    verifierExpectedArtifactHash,
    bondClientBondBps,
    bondWorkerBondBps,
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
  ] = contractReads;

  if (getAddress(managerRegistry) !== getAddress(manifest.core.registry)) {
    throw new Error("JobManager registry mismatch");
  }
  if (getAddress(managerVault) !== getAddress(manifest.core.vault)) {
    throw new Error("JobManager vault mismatch");
  }
  if (getAddress(managerReceipts) !== getAddress(manifest.core.receipts)) {
    throw new Error("JobManager receipts mismatch");
  }
  if (getAddress(managerTreasury) !== getAddress(manifest.constructor.treasury)) {
    throw new Error("JobManager treasury mismatch");
  }
  if (getAddress(disputeArbitrator) !== getAddress(manifest.constructor.arbitrator)) {
    throw new Error("MultisigDispute arbitrator mismatch");
  }
  if (getAddress(assignmentWorker) !== getAddress(manifest.constructor.selectedWorker)) {
    throw new Error("DirectHireAssignment selectedWorker mismatch");
  }
  if (String(verifierExpectedArtifactHash) !== manifest.constructor.expectedArtifactHash) {
    throw new Error("StaticContentVerifier expectedArtifactHash mismatch");
  }
  if (Number(bondClientBondBps) !== manifest.constructor.clientBondBps) {
    throw new Error("FlatBond clientBondBps mismatch");
  }
  if (Number(bondWorkerBondBps) !== manifest.constructor.workerBondBps) {
    throw new Error("FlatBond workerBondBps mismatch");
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
    const managerReceipt = await retryRateLimitedRpc(() =>
      client.getTransactionReceipt({
        hash: manifest.deploymentTxHashes!.core.manager,
      }),
    );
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

    const deploymentReceipts = await mapRpcSequentially(
      deploymentTxChecks,
      async ([name, address, hash]) => {
        const receipt = await retryRateLimitedRpc(() =>
          client.getTransactionReceipt({ hash }),
        );
        return { name, address, receipt };
      },
    );
    for (const { name, address, receipt } of deploymentReceipts) {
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
