import { describe, expect, it } from "vitest";

import {
  parseRelease2DeploymentManifest,
  stringifyRelease2DeploymentManifest,
  type Release2DeploymentManifest,
} from "../src/index.js";

const address = (digit: string) => `0x${digit.repeat(40)}` as const;

const validManifest: Release2DeploymentManifest = {
  chain: {
    network: "pharos_atlantic",
    id: 688689,
    name: "Pharos Atlantic",
    rpcUrl: "https://atlantic.dplabs-internal.com",
    explorerUrl: "https://atlantic.pharosscan.xyz",
  },
  release1: {
    manager: address("1"),
    registry: address("2"),
    vault: address("3"),
    receipts: address("4"),
  },
  release2: {
    agents: address("5"),
    reputation: address("6"),
  },
  deploymentBlock: 12345,
  services: {
    workerUrl: "https://pharos-x402.example.workers.dev",
    supabaseUrl: "https://example.supabase.co",
    walrus: {
      network: "testnet",
      aggregatorUrl: "https://aggregator.walrus-testnet.walrus.space",
      publisherUrl: "https://publisher.walrus-testnet.walrus.space",
    },
  },
};

describe("Release 2 deployment manifest", () => {
  it("requires canonical sources, registries, deployment block, and public services", () => {
    expect(parseRelease2DeploymentManifest(validManifest)).toEqual(validManifest);

    for (const invalid of [
      { ...validManifest, deploymentBlock: 0 },
      {
        ...validManifest,
        release2: { ...validManifest.release2, agents: address("0") },
      },
      {
        ...validManifest,
        services: { ...validManifest.services, workerUrl: "not-a-url" },
      },
      {
        ...validManifest,
        services: {
          ...validManifest.services,
          walrus: { ...validManifest.services.walrus, network: "mainnet" },
        },
      },
    ]) {
      expect(() => parseRelease2DeploymentManifest(invalid)).toThrow();
    }
  });

  it("rejects secrets and publishes sanitized JSON", () => {
    expect(() =>
      parseRelease2DeploymentManifest({
        ...validManifest,
        services: { ...validManifest.services, apiKey: "never publish" },
      }),
    ).toThrow(/secret-like/i);

    const json = stringifyRelease2DeploymentManifest(validManifest);
    expect(json).not.toContain("apiKey");
    expect(parseRelease2DeploymentManifest(JSON.parse(json))).toEqual(validManifest);
  });
});
