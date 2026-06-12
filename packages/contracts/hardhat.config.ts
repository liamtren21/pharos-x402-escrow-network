import hardhatToolboxViem from "@nomicfoundation/hardhat-toolbox-viem";
import { configVariable, defineConfig } from "hardhat/config";

export default defineConfig({
  plugins: [hardhatToolboxViem],
  solidity: "0.8.28",
  networks: {
    pharosAtlantic: {
      type: "http",
      chainType: "l1",
      chainId: 688689,
      url: configVariable("PHAROS_ATLANTIC_RPC_URL"),
      accounts: [configVariable("PHAROS_DEPLOYER_PRIVATE_KEY")],
    },
  },
});
