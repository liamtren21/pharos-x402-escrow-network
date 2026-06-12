import { defineChain } from "viem";

export const ATLANTIC_NETWORK = "pharos_atlantic";
export const ATLANTIC_CHAIN_ID = 688689;
export const ATLANTIC_RPC_URL = "https://atlantic.dplabs-internal.com";
export const ATLANTIC_EXPLORER_URL = "https://atlantic.pharosscan.xyz";

export type PharosPublicEnv = Partial<
  Record<
    | "PHAROS_NETWORK"
    | "PHAROS_ATLANTIC_CHAIN_ID"
    | "PHAROS_ATLANTIC_RPC_URL"
    | "PHAROS_ATLANTIC_EXPLORER_URL"
    | "PUBLIC_PHAROS_NETWORK"
    | "PUBLIC_PHAROS_CHAIN_ID"
    | "PUBLIC_PHAROS_RPC_URL"
    | "PUBLIC_PHAROS_EXPLORER_URL",
    string
  >
>;

export function getPharosAtlanticConfig(env: PharosPublicEnv = {}) {
  const network = env.PHAROS_NETWORK ?? env.PUBLIC_PHAROS_NETWORK ?? ATLANTIC_NETWORK;
  const chainId = Number(
    env.PHAROS_ATLANTIC_CHAIN_ID ?? env.PUBLIC_PHAROS_CHAIN_ID ?? ATLANTIC_CHAIN_ID,
  );
  const rpcUrl =
    env.PHAROS_ATLANTIC_RPC_URL ?? env.PUBLIC_PHAROS_RPC_URL ?? ATLANTIC_RPC_URL;
  const explorerUrl =
    env.PHAROS_ATLANTIC_EXPLORER_URL ??
    env.PUBLIC_PHAROS_EXPLORER_URL ??
    ATLANTIC_EXPLORER_URL;

  if (network !== ATLANTIC_NETWORK || chainId !== ATLANTIC_CHAIN_ID) {
    throw new Error("Only Pharos Atlantic public configuration is supported");
  }
  return { network, chainId, rpcUrl, explorerUrl } as const;
}

export const pharosAtlantic = defineChain({
  id: ATLANTIC_CHAIN_ID,
  name: "Pharos Atlantic",
  nativeCurrency: { name: "Pharos", symbol: "PHRS", decimals: 18 },
  rpcUrls: { default: { http: [ATLANTIC_RPC_URL] } },
  blockExplorers: {
    default: { name: "PharosScan", url: ATLANTIC_EXPLORER_URL },
  },
});
