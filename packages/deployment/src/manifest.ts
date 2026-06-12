import { isAddress, zeroAddress, type Address } from "viem";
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

const addressRecord = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject(shape);

export const deploymentManifestSchema = z.strictObject({
  chain: z.strictObject({
    network: z.literal(ATLANTIC_NETWORK),
    id: z.literal(ATLANTIC_CHAIN_ID),
    name: z.literal("Pharos Atlantic"),
    rpcUrl: z.literal(ATLANTIC_RPC_URL),
    explorerUrl: z.literal(ATLANTIC_EXPLORER_URL),
  }),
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
