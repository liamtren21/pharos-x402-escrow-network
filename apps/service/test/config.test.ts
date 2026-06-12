import { describe, expect, it } from "vitest";
import { getAddress } from "viem";

import { loadServiceConfig } from "../src/config.js";

const key = `0x${"11".repeat(32)}` as const;
const address = "0x1111111111111111111111111111111111111111";
const hash = `0x${"22".repeat(32)}`;
const manifest = {
  chain: {
    network: "pharos_atlantic",
    id: 688689,
    name: "Pharos Atlantic",
    rpcUrl: "https://atlantic.dplabs-internal.com",
    explorerUrl: "https://atlantic.pharosscan.xyz",
  },
  serviceWallet: address,
  core: {
    manager: "0x2222222222222222222222222222222222222222",
    registry: "0x3333333333333333333333333333333333333333",
    vault: "0x4444444444444444444444444444444444444444",
    receipts: "0x5555555555555555555555555555555555555555",
  },
  modules: {
    assignment: "0x6666666666666666666666666666666666666666",
    payment: "0x7777777777777777777777777777777777777777",
    verifier: "0x8888888888888888888888888888888888888888",
    dispute: "0x9999999999999999999999999999999999999999",
    bond: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    fee: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  },
  tokens: { mock: "0xcccccccccccccccccccccccccccccccccccccccc" },
};

const validEnv = {
  PHAROS_ATLANTIC_RPC_URL: "https://rpc.example",
  PHAROS_ATLANTIC_CHAIN_ID: "688689",
  PHAROS_DEPLOYER_PRIVATE_KEY: key,
  PHAROS_DEPLOYMENT_FILE: "deployments/atlantic.json",
  PHAROS_EXPECTED_ARTIFACT_HASH: hash,
  SERVICE_API_TOKEN: "public-demo-abuse-token",
  SERVICE_ALLOWED_CLIENT: "0xdddddddddddddddddddddddddddddddddddddddd",
  SERVICE_PORT: "8787",
};

const dependencies = {
  readJson: () => manifest,
  deriveAddress: () => address,
};

describe("loadServiceConfig", () => {
  it.each([
    "PHAROS_DEPLOYER_PRIVATE_KEY",
    "PHAROS_DEPLOYMENT_FILE",
    "PHAROS_EXPECTED_ARTIFACT_HASH",
    "SERVICE_API_TOKEN",
    "SERVICE_ALLOWED_CLIENT",
  ] as const)(
    "rejects missing %s",
    (name) => {
      expect(() =>
        loadServiceConfig({ ...validEnv, [name]: undefined }, dependencies),
      ).toThrow(name);
    },
  );

  it.each(["bad", `0x${"00".repeat(31)}`, `0x${"00".repeat(32)}`])(
    "rejects invalid PHAROS_EXPECTED_ARTIFACT_HASH %s",
    (value) => {
      expect(() =>
        loadServiceConfig(
          { ...validEnv, PHAROS_EXPECTED_ARTIFACT_HASH: value },
          dependencies,
        ),
      ).toThrow("PHAROS_EXPECTED_ARTIFACT_HASH");
    },
  );

  it("rejects a key whose address differs from the manifest service wallet", () => {
    expect(() =>
      loadServiceConfig(validEnv, {
        ...dependencies,
        deriveAddress: () => "0xdddddddddddddddddddddddddddddddddddddddd",
      }),
    ).toThrow("serviceWallet");
  });

  it("rejects a chain other than Atlantic 688689", () => {
    expect(() =>
      loadServiceConfig({ ...validEnv, PHAROS_ATLANTIC_CHAIN_ID: "1" }, dependencies),
    ).toThrow("688689");
  });

  it("returns only safe public configuration", () => {
    const config = loadServiceConfig(validEnv, dependencies);
    expect(JSON.stringify(config)).not.toContain(key);
    expect(config).not.toHaveProperty("privateKey");
    expect(config.serviceWallet).toBe(address);
    expect(config.expectedArtifactHash).toBe(hash);
    expect(config.allowedOrigin).toBe("http://localhost:5173");
    expect(config.rateLimitMax).toBe(10);
    expect(config.rateLimitWindowMs).toBe(60_000);
    expect(config.allowedClient).toBe(getAddress("0xdddddddddddddddddddddddddddddddddddddddd"));
  });

  it("accepts one configured browser origin", () => {
    const config = loadServiceConfig(
      { ...validEnv, SERVICE_ALLOWED_ORIGIN: "https://dashboard.example" },
      dependencies,
    );
    expect(config.allowedOrigin).toBe("https://dashboard.example");
  });
});
