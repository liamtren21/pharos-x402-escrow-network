import { createPublicClient, createWalletClient, custom, http, type Address, type EIP1193Provider } from "viem";
import { pharosAtlantic, type DashboardConfig } from "./config";

declare global {
  interface Window { ethereum?: EIP1193Provider }
}

export async function ensureAtlantic(provider: EIP1193Provider) {
  const chainId = `0x${pharosAtlantic.id.toString(16)}`;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error) {
    if ((error as { code?: number }).code !== 4902) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId,
        chainName: pharosAtlantic.name,
        nativeCurrency: pharosAtlantic.nativeCurrency,
        rpcUrls: [...pharosAtlantic.rpcUrls.default.http],
        blockExplorerUrls: [pharosAtlantic.blockExplorers.default.url],
      }],
    });
  }
}

export async function connectWallet(config: DashboardConfig) {
  if (!window.ethereum) throw new Error("MetaMask is required to run the client demo");
  await ensureAtlantic(window.ethereum);
  const walletClient = createWalletClient({ chain: pharosAtlantic, transport: custom(window.ethereum) });
  const [account] = await walletClient.requestAddresses();
  if (!account) throw new Error("No MetaMask account selected");
  return {
    account: account as Address,
    walletClient,
    publicClient: createPublicClient({ chain: pharosAtlantic, transport: http(config.rpcUrl) }),
  };
}
