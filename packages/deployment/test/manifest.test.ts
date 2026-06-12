import { describe, expect, it } from "vitest";

import {
  ATLANTIC_CHAIN_ID,
  ATLANTIC_NETWORK,
  ATLANTIC_RPC_URL,
  getPharosAtlanticConfig,
  parseDeploymentManifest,
  stringifyDeploymentManifest,
  type DeploymentManifest,
} from "../src/index.js";

const address = (digit: string) => `0x${digit.repeat(40)}` as const;

const validManifest: DeploymentManifest = {
  chain: {
    network: "pharos_atlantic",
    id: 688689,
    name: "Pharos Atlantic",
    rpcUrl: "https://atlantic.dplabs-internal.com",
    explorerUrl: "https://atlantic.pharosscan.xyz",
  },
  serviceWallet: address("1"),
  core: {
    manager: address("2"),
    registry: address("3"),
    vault: address("4"),
    receipts: address("5"),
  },
  modules: {
    assignment: address("6"),
    payment: address("7"),
    verifier: address("8"),
    dispute: address("9"),
    bond: address("a"),
    fee: address("b"),
  },
  tokens: {
    mock: address("c"),
  },
};

describe("Atlantic deployment manifest", () => {
  it("uses the existing project Atlantic public configuration", () => {
    expect(ATLANTIC_NETWORK).toBe("pharos_atlantic");
    expect(ATLANTIC_CHAIN_ID).toBe(688689);
    expect(ATLANTIC_RPC_URL).toBe("https://atlantic.dplabs-internal.com");
    expect(parseDeploymentManifest(validManifest).chain.id).toBe(688689);
    expect(() =>
      parseDeploymentManifest({
        ...validManifest,
        chain: { ...validManifest.chain, id: 1 },
      }),
    ).toThrow();
  });

  it("supports browser-safe public Atlantic configuration", () => {
    expect(
      getPharosAtlanticConfig({
        PUBLIC_PHAROS_NETWORK: "pharos_atlantic",
        PUBLIC_PHAROS_CHAIN_ID: "688689",
        PUBLIC_PHAROS_RPC_URL: "https://public.example",
        PUBLIC_PHAROS_EXPLORER_URL: "https://explorer.example",
      }),
    ).toMatchObject({
      network: "pharos_atlantic",
      chainId: 688689,
      rpcUrl: "https://public.example",
      explorerUrl: "https://explorer.example",
    });
  });

  it("requires valid service, core, module, and token addresses", () => {
    expect(parseDeploymentManifest(validManifest)).toEqual(validManifest);

    for (const invalid of [
      { ...validManifest, serviceWallet: undefined },
      {
        ...validManifest,
        core: { ...validManifest.core, manager: "not-an-address" },
      },
      {
        ...validManifest,
        modules: { ...validManifest.modules, verifier: undefined },
      },
      {
        ...validManifest,
        tokens: { ...validManifest.tokens, mock: address("0") },
      },
    ]) {
      expect(() => parseDeploymentManifest(invalid)).toThrow();
    }
  });

  it("rejects secret-like property names at any depth", () => {
    for (const secretField of ["privateKey", "secret", "api_key"]) {
      expect(() =>
        parseDeploymentManifest({
          ...validManifest,
          metadata: { [secretField]: "must never be published" },
        }),
      ).toThrow(/secret-like/i);
    }
  });

  it("round-trips through sanitized JSON", () => {
    const json = stringifyDeploymentManifest(validManifest);

    expect(json).not.toContain("privateKey");
    expect(parseDeploymentManifest(JSON.parse(json))).toEqual(validManifest);
  });
});
