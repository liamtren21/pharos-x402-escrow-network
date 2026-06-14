import { isAddress, isHash, zeroAddress, type Address, type Hash } from "viem";
import { z } from "zod";

import {
  ATLANTIC_CHAIN_ID,
  ATLANTIC_EXPLORER_URL,
  ATLANTIC_NETWORK,
  ATLANTIC_RPC_URL,
} from "./atlantic.js";

const publicAddressSchema = z.custom<Address>(
  (value) => typeof value === "string" && isAddress(value) && value !== zeroAddress,
  "Expected a non-zero EVM address",
);

const nonZeroHashSchema = z.custom<Hash>(
  (value) =>
    typeof value === "string"
    && isHash(value)
    && value !== "0x0000000000000000000000000000000000000000000000000000000000000000",
  "Expected a non-zero hash",
);

const addressRecord = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject(shape);

const atlanticChainSchema = z.strictObject({
  network: z.literal(ATLANTIC_NETWORK),
  id: z.literal(ATLANTIC_CHAIN_ID),
  name: z.literal("Pharos Atlantic"),
  rpcUrl: z.literal(ATLANTIC_RPC_URL),
  explorerUrl: z.literal(ATLANTIC_EXPLORER_URL),
});

const publicHttpsUrlSchema = z
  .url()
  .refine((value) => new URL(value).protocol === "https:", "Expected an HTTPS URL");

const safeDeploymentIdSchema = z
  .string()
  .regex(
    /^[a-zA-Z][a-zA-Z0-9_-]*$/,
    "Deployment ID must start with a letter and contain only letters, numbers, dashes, or underscores",
  );

export const DEFAULT_RELEASE3A_MANIFEST_PATH = "deployments/atlantic-release3a.json";

const safeRelease3AManifestPathSchema = z
  .string()
  .regex(
    /^deployments\/[A-Za-z0-9._-]+\.json$/,
    "Expected a relative deployments/*.json path",
  );

const release3AHashBundleSchema = z.strictObject({
  arbitrator: nonZeroHashSchema,
  core: z.strictObject({
    manager: nonZeroHashSchema,
    registry: nonZeroHashSchema,
    vault: nonZeroHashSchema,
    receipts: nonZeroHashSchema,
  }),
  modules: z.strictObject({
    assignment: nonZeroHashSchema,
    payment: nonZeroHashSchema,
    verifier: nonZeroHashSchema,
    dispute: nonZeroHashSchema,
    bond: nonZeroHashSchema,
    fee: nonZeroHashSchema,
  }),
  tokens: z.strictObject({
    mock: nonZeroHashSchema,
  }),
});

const release3ADeploymentTxHashBundleSchema = z.strictObject({
  core: z.strictObject({
    manager: nonZeroHashSchema,
  }),
  modules: z.strictObject({
    assignment: nonZeroHashSchema,
    payment: nonZeroHashSchema,
    verifier: nonZeroHashSchema,
    dispute: nonZeroHashSchema,
    bond: nonZeroHashSchema,
    fee: nonZeroHashSchema,
  }),
  tokens: z.strictObject({
    mock: nonZeroHashSchema,
  }),
});

export const release3AConstructorSchema = z.strictObject({
  treasury: publicAddressSchema,
  arbitrator: publicAddressSchema,
  selectedWorker: publicAddressSchema,
  expectedArtifactHash: nonZeroHashSchema,
  clientBondBps: z.literal(500),
  workerBondBps: z.literal(250),
});

export type Release3AConstructor = z.infer<typeof release3AConstructorSchema>;

export const deploymentManifestSchema = z.strictObject({
  chain: atlanticChainSchema,
  serviceWallet: publicAddressSchema,
  core: addressRecord({
    manager: publicAddressSchema,
    registry: publicAddressSchema,
    vault: publicAddressSchema,
    receipts: publicAddressSchema,
  }),
  modules: addressRecord({
    assignment: publicAddressSchema,
    payment: publicAddressSchema,
    verifier: publicAddressSchema,
    dispute: publicAddressSchema,
    bond: publicAddressSchema,
    fee: publicAddressSchema,
  }),
  tokens: addressRecord({
    mock: publicAddressSchema,
  }),
});

export type DeploymentManifest = z.infer<typeof deploymentManifestSchema>;

export const release2DeploymentManifestSchema = z.strictObject({
  chain: atlanticChainSchema,
  release1: addressRecord({
    manager: publicAddressSchema,
    registry: publicAddressSchema,
    vault: publicAddressSchema,
    receipts: publicAddressSchema,
  }),
  release2: addressRecord({
    agents: publicAddressSchema,
    reputation: publicAddressSchema,
  }),
  deploymentBlock: z.number().int().positive(),
  services: z.strictObject({
    workerUrl: publicHttpsUrlSchema,
    supabaseUrl: publicHttpsUrlSchema,
    walrus: z.strictObject({
      network: z.literal("testnet"),
      aggregatorUrl: publicHttpsUrlSchema,
      publisherUrl: publicHttpsUrlSchema,
    }),
  }),
});

export type Release2DeploymentManifest = z.infer<
  typeof release2DeploymentManifestSchema
>;

export const release3ADeploymentManifestSchema = z.strictObject({
  chain: atlanticChainSchema,
  deploymentId: safeDeploymentIdSchema,
  deploymentBlock: z.number().int().positive(),
  deployer: publicAddressSchema,
  serviceWallet: publicAddressSchema,
  constructor: release3AConstructorSchema,
  core: addressRecord({
    manager: publicAddressSchema,
    registry: publicAddressSchema,
    vault: publicAddressSchema,
    receipts: publicAddressSchema,
  }),
  modules: addressRecord({
    assignment: publicAddressSchema,
    payment: publicAddressSchema,
    verifier: publicAddressSchema,
    dispute: publicAddressSchema,
    bond: publicAddressSchema,
    fee: publicAddressSchema,
  }),
  tokens: addressRecord({
    mock: publicAddressSchema,
  }),
  bytecodeHashes: release3AHashBundleSchema.optional(),
  deploymentTxHashes: release3ADeploymentTxHashBundleSchema.optional(),
});

export type Release3ADeploymentManifest = z.infer<
  typeof release3ADeploymentManifestSchema
>;

export function resolveRelease3AManifestPath(value?: string): string {
  return safeRelease3AManifestPathSchema.parse(
    value ?? DEFAULT_RELEASE3A_MANIFEST_PATH,
  );
}

const secretLikeName = /(private|secret|key)/i;

function rejectSecretLikeProperties(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) rejectSecretLikeProperties(item);
    return;
  }
  if (value === null || typeof value !== "object") return;

  for (const [name, child] of Object.entries(value)) {
    if (secretLikeName.test(name)) {
      throw new Error(`Deployment manifest contains secret-like property name: ${name}`);
    }
    rejectSecretLikeProperties(child);
  }
}

export function parseDeploymentManifest(value: unknown): DeploymentManifest {
  rejectSecretLikeProperties(value);
  return deploymentManifestSchema.parse(value);
}

export function stringifyDeploymentManifest(value: unknown): string {
  return `${JSON.stringify(parseDeploymentManifest(value), null, 2)}\n`;
}

export function parseRelease2DeploymentManifest(
  value: unknown,
): Release2DeploymentManifest {
  rejectSecretLikeProperties(value);
  return release2DeploymentManifestSchema.parse(value);
}

export function stringifyRelease2DeploymentManifest(value: unknown): string {
  return `${JSON.stringify(parseRelease2DeploymentManifest(value), null, 2)}\n`;
}

export function parseRelease3ADeploymentManifest(
  value: unknown,
): Release3ADeploymentManifest {
  rejectSecretLikeProperties(value);
  return release3ADeploymentManifestSchema.parse(value);
}

export function stringifyRelease3ADeploymentManifest(value: unknown): string {
  return `${JSON.stringify(parseRelease3ADeploymentManifest(value), null, 2)}\n`;
}
