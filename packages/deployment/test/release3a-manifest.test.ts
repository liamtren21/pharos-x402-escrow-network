import { describe, expect, it } from "vitest";

import {
  DEFAULT_RELEASE3A_MANIFEST_PATH,
  parseRelease3ADeploymentManifest,
  resolveRelease3AManifestPath,
  stringifyRelease3ADeploymentManifest,
  type Release3ADeploymentManifest,
} from "../src/index.js";

const address = (digit: string) => `0x${digit.repeat(40)}` as const;
const hash = (digit: string) => `0x${digit.repeat(64)}` as const;

const baseManifest: Release3ADeploymentManifest = {
  chain: {
    network: "pharos_atlantic",
    id: 688689,
    name: "Pharos Atlantic",
    rpcUrl: "https://atlantic.dplabs-internal.com",
    explorerUrl: "https://atlantic.pharosscan.xyz",
  },
  deploymentId: "atlantic-release-3a",
  deploymentBlock: 123456,
  deployer: address("1"),
  serviceWallet: address("2"),
  constructor: {
    treasury: address("3"),
    arbitrator: address("4"),
    selectedWorker: address("2"),
    expectedArtifactHash: hash("d"),
    clientBondBps: 500,
    workerBondBps: 250,
  },
  core: {
    manager: address("5"),
    registry: address("6"),
    vault: address("7"),
    receipts: address("8"),
  },
  modules: {
    assignment: address("9"),
    payment: address("a"),
    verifier: address("b"),
    dispute: address("c"),
    bond: address("d"),
    fee: address("e"),
  },
  tokens: {
    mock: address("f"),
  },
  bytecodeHashes: {
    arbitrator: hash("1"),
    core: {
      manager: hash("2"),
      registry: hash("3"),
      vault: hash("4"),
      receipts: hash("5"),
    },
    modules: {
      assignment: hash("6"),
      payment: hash("7"),
      verifier: hash("8"),
      dispute: hash("9"),
      bond: hash("a"),
      fee: hash("b"),
    },
    tokens: {
      mock: hash("c"),
    },
  },
  deploymentTxHashes: {
    core: {
      manager: hash("d"),
    },
    modules: {
      assignment: hash("e"),
      payment: hash("f"),
      verifier: hash("1"),
      dispute: hash("2"),
      bond: hash("3"),
      fee: hash("4"),
    },
    tokens: {
      mock: hash("5"),
    },
  },
};

describe("Release 3A deployment manifest", () => {
  it("accepts the full Atlantic Release 3A manifest shape", () => {
    expect(parseRelease3ADeploymentManifest(baseManifest)).toEqual(baseManifest);
    expect(JSON.parse(stringifyRelease3ADeploymentManifest(baseManifest))).toEqual(
      baseManifest,
    );
  });

  it("accepts manifests without optional hashes when they are unavailable", () => {
    const { bytecodeHashes, deploymentTxHashes, ...manifest } = baseManifest;

    expect(parseRelease3ADeploymentManifest(manifest)).toEqual(manifest);
  });

  it("defaults the public manifest path independently of deployment id", () => {
    expect(DEFAULT_RELEASE3A_MANIFEST_PATH).toBe("deployments/atlantic-release3a.json");
    expect(resolveRelease3AManifestPath()).toBe(DEFAULT_RELEASE3A_MANIFEST_PATH);
    expect(resolveRelease3AManifestPath("deployments/custom-release3a.json")).toBe(
      "deployments/custom-release3a.json",
    );
  });

  it("rejects unsafe manifest path overrides", () => {
    for (const invalid of [
      "../atlantic-release3a.json",
      "/tmp/atlantic-release3a.json",
      "deployments/../atlantic-release3a.json",
      "deployments/release3a.txt",
    ]) {
      expect(() => resolveRelease3AManifestPath(invalid)).toThrow();
    }
  });

  it("rejects zero and invalid public addresses", () => {
    for (const invalid of [
      {
        ...baseManifest,
        constructor: { ...baseManifest.constructor, treasury: address("0") },
      },
      {
        ...baseManifest,
        constructor: { ...baseManifest.constructor, arbitrator: "not-an-address" },
      },
      {
        ...baseManifest,
        constructor: { ...baseManifest.constructor, selectedWorker: address("0") },
      },
    ]) {
      expect(() => parseRelease3ADeploymentManifest(invalid)).toThrow();
    }
  });

  it("rejects missing or invalid constructor config", () => {
    const { constructor: _constructor, ...withoutConstructor } = baseManifest;
    expect(() => parseRelease3ADeploymentManifest(withoutConstructor)).toThrow();
    const { selectedWorker: _selectedWorker, ...withoutSelectedWorker } =
      baseManifest.constructor;
    expect(() =>
      parseRelease3ADeploymentManifest({
        ...baseManifest,
        constructor: withoutSelectedWorker as typeof baseManifest.constructor,
      }),
    ).toThrow();
    expect(() =>
      parseRelease3ADeploymentManifest({
        ...baseManifest,
        constructor: {
          ...baseManifest.constructor,
          expectedArtifactHash: "0x0000000000000000000000000000000000000000000000000000000000000000",
        },
      }),
    ).toThrow();
    expect(() =>
      parseRelease3ADeploymentManifest({
        ...baseManifest,
        constructor: {
          ...baseManifest.constructor,
          clientBondBps: 400,
        },
      }),
    ).toThrow();
    expect(() =>
      parseRelease3ADeploymentManifest({
        ...baseManifest,
        constructor: {
          ...baseManifest.constructor,
          workerBondBps: 300,
        },
      }),
    ).toThrow();
  });

  it("rejects secret-like property names at any depth", () => {
    expect(() =>
      parseRelease3ADeploymentManifest({
        ...baseManifest,
        metadata: { privateKey: "never publish" },
      }),
    ).toThrow(/secret-like/i);
  });
});
