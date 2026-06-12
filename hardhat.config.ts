import hardhatToolboxViem from "@nomicfoundation/hardhat-toolbox-viem";
import { defineConfig } from "hardhat/config";

export default defineConfig({
  plugins: [hardhatToolboxViem],
  solidity: "0.8.28",
  paths: {
    sources: "./packages/contracts/contracts",
    artifacts: "./packages/contracts/artifacts",
    cache: "./packages/contracts/cache",
  },
});
