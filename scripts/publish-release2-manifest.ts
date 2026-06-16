import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Address } from "viem";

import {
  ATLANTIC_CHAIN_ID,
  ATLANTIC_EXPLORER_URL,
  ATLANTIC_NETWORK,
  ATLANTIC_RPC_URL,
  parseDeploymentManifest,
  stringifyRelease2DeploymentManifest,
  type Release2DeploymentManifest,
} from "../packages/deployment/src/index.js";
import { writeFileAtomic } from "../packages/deployment/src/publishing.js";

const release1 = parseDeploymentManifest(
  JSON.parse(readFileSync(resolve("deployments/atlantic.json"), "utf8")),
);
const contracts = JSON.parse(
  readFileSync(resolve("deployments/atlantic-release2-contracts.json"), "utf8"),
) as {
  deploymentBlock: number;
  agents: Address;
  reputation: Address;
};

const manifest: Release2DeploymentManifest = {
  chain: {
    network: ATLANTIC_NETWORK,
    id: ATLANTIC_CHAIN_ID,
    name: "Pharos Atlantic",
    rpcUrl: ATLANTIC_RPC_URL,
    explorerUrl: ATLANTIC_EXPLORER_URL,
  },
  release1: release1.core,
  release2: {
    agents: contracts.agents,
    reputation: contracts.reputation,
  },
  deploymentBlock: contracts.deploymentBlock,
  services: {
    workerUrl: "https://pharos-x402-gateway.maixuancanh-pharos.workers.dev",
    supabaseUrl: "https://ayaafoyurgzwekkdkkxw.supabase.co",
    walrus: {
      network: "testnet",
      aggregatorUrl: "https://aggregator.walrus-testnet.walrus.space",
      publisherUrl: "https://publisher.walrus-testnet.walrus.space",
    },
  },
};

const manifestPath = resolve("deployments/atlantic-release2.json");
writeFileAtomic(manifestPath, stringifyRelease2DeploymentManifest(manifest));
console.log(`Wrote sanitized Release 2 manifest to ${manifestPath}`);
