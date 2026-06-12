import { readFileSync } from "node:fs";

import {
  ATLANTIC_CHAIN_ID,
  getPharosAtlanticConfig,
  parseDeploymentManifest,
  type DeploymentManifest,
} from "@pharos-escrow/deployment";
import { getAddress, isHash, type Address, type Hash } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export interface ServiceConfig {
  chainId: typeof ATLANTIC_CHAIN_ID;
  rpcUrl: string;
  port: number;
  serviceWallet: Address;
  manager: Address;
  registry: Address;
  verifier: Address;
  expectedArtifactHash: Hash;
  allowedOrigin: string;
}

type Env = Partial<Record<
  | "PHAROS_ATLANTIC_RPC_URL"
  | "PHAROS_ATLANTIC_CHAIN_ID"
  | "PHAROS_DEPLOYER_PRIVATE_KEY"
  | "PHAROS_DEPLOYMENT_FILE"
  | "PHAROS_EXPECTED_ARTIFACT_HASH"
  | "SERVICE_ALLOWED_ORIGIN"
  | "SERVICE_PORT",
  string
>>;

interface ConfigDependencies {
  readJson(path: string): unknown;
  deriveAddress(privateKey: Hash): Address;
}

const defaultDependencies: ConfigDependencies = {
  readJson: (path) => JSON.parse(readFileSync(path, "utf8")),
  deriveAddress: (privateKey) => privateKeyToAccount(privateKey).address,
};

function required(env: Env, name: keyof Env): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

export function loadServiceConfig(
  env: Env,
  dependencies: ConfigDependencies = defaultDependencies,
): ServiceConfig {
  const privateKey = required(env, "PHAROS_DEPLOYER_PRIVATE_KEY");
  if (!isHash(privateKey)) {
    throw new Error("PHAROS_DEPLOYER_PRIVATE_KEY must be a 32-byte hex private key");
  }

  if (Number(env.PHAROS_ATLANTIC_CHAIN_ID) !== ATLANTIC_CHAIN_ID) {
    throw new Error(`Service supports only Pharos Atlantic chain ${ATLANTIC_CHAIN_ID}`);
  }
  const { chainId, rpcUrl } = getPharosAtlanticConfig(env);

  const manifestPath = required(env, "PHAROS_DEPLOYMENT_FILE");
  const manifest: DeploymentManifest = parseDeploymentManifest(
    dependencies.readJson(manifestPath),
  );
  const serviceWallet = getAddress(dependencies.deriveAddress(privateKey));
  if (serviceWallet !== getAddress(manifest.serviceWallet)) {
    throw new Error("PHAROS_DEPLOYER_PRIVATE_KEY does not match manifest serviceWallet");
  }

  const expectedArtifactHash = required(env, "PHAROS_EXPECTED_ARTIFACT_HASH");
  if (!isHash(expectedArtifactHash) || /^0x0{64}$/i.test(expectedArtifactHash)) {
    throw new Error("PHAROS_EXPECTED_ARTIFACT_HASH must be a non-zero bytes32 hex value");
  }

  const port = Number(env.SERVICE_PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SERVICE_PORT must be an integer between 1 and 65535");
  }
  const allowedOrigin = new URL(
    env.SERVICE_ALLOWED_ORIGIN ?? "http://localhost:5173",
  );
  if (allowedOrigin.origin !== allowedOrigin.href.replace(/\/$/, "")) {
    throw new Error("SERVICE_ALLOWED_ORIGIN must be one HTTP(S) origin without a path");
  }
  if (!["http:", "https:"].includes(allowedOrigin.protocol)) {
    throw new Error("SERVICE_ALLOWED_ORIGIN must be one HTTP(S) origin without a path");
  }

  return {
    chainId: ATLANTIC_CHAIN_ID,
    rpcUrl,
    port,
    serviceWallet,
    manager: manifest.core.manager,
    registry: manifest.core.registry,
    verifier: manifest.modules.verifier,
    expectedArtifactHash,
    allowedOrigin: allowedOrigin.origin,
  };
}
