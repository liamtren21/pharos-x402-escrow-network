import {
  ATLANTIC_CHAIN_ID,
  ATLANTIC_EXPLORER_URL,
  ATLANTIC_RPC_URL,
  pharosAtlantic,
} from "@pharos-escrow/deployment/atlantic";
import { getAddress, isAddress, type Address, type Hash } from "viem";

export interface DashboardConfig {
  chainId: typeof ATLANTIC_CHAIN_ID;
  rpcUrl: string;
  explorerUrl: string;
  serviceUrl: string;
  serviceToken: string;
  artifactHash: Hash;
  serviceWallet: Address;
  core: { manager: Address; registry: Address; vault: Address; receipts: Address };
  modules: { assignment: Address; payment: Address; verifier: Address; dispute: Address; bond: Address; fee: Address };
  token: Address;
}

const env = import.meta.env;
const address = (name: string): Address => {
  const value = env[name];
  if (typeof value !== "string" || !isAddress(value)) throw new Error(`${name} is not configured`);
  return getAddress(value);
};
const hash = (name: string): Hash => {
  const value = env[name];
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(value)) throw new Error(`${name} is not configured`);
  return value as Hash;
};

export function loadDashboardConfig(): DashboardConfig {
  return {
    chainId: ATLANTIC_CHAIN_ID,
    rpcUrl: env.PUBLIC_PHAROS_RPC_URL || ATLANTIC_RPC_URL,
    explorerUrl: env.PUBLIC_PHAROS_EXPLORER_URL || ATLANTIC_EXPLORER_URL,
    serviceUrl: env.VITE_SERVICE_URL || "http://localhost:8787",
    serviceToken: env.VITE_SERVICE_API_TOKEN || "",
    artifactHash: hash("VITE_EXPECTED_ARTIFACT_HASH"),
    serviceWallet: address("VITE_SERVICE_WALLET"),
    core: {
      manager: address("VITE_MANAGER_ADDRESS"),
      registry: address("VITE_REGISTRY_ADDRESS"),
      vault: address("VITE_VAULT_ADDRESS"),
      receipts: address("VITE_RECEIPTS_ADDRESS"),
    },
    modules: {
      assignment: address("VITE_ASSIGNMENT_MODULE"),
      payment: address("VITE_PAYMENT_MODULE"),
      verifier: address("VITE_VERIFIER_MODULE"),
      dispute: address("VITE_DISPUTE_MODULE"),
      bond: address("VITE_BOND_MODULE"),
      fee: address("VITE_FEE_MODULE"),
    },
    token: address("VITE_TOKEN_ADDRESS"),
  };
}

export { pharosAtlantic };
