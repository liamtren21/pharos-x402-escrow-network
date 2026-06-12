import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  DEFAULT_ATLANTIC_DEPLOYMENT_ID,
  getIgnitionAddressesPath,
  resolveAtlanticDeploymentId,
  writeFileAtomic,
} from "../src/publishing.js";

describe("Atlantic deployment publishing", () => {
  it("uses a stable versioned deployment ID and accepts a safe override", () => {
    expect(DEFAULT_ATLANTIC_DEPLOYMENT_ID).toBe("atlantic-release-1");
    expect(resolveAtlanticDeploymentId(undefined)).toBe("atlantic-release-1");
    expect(resolveAtlanticDeploymentId("atlantic-release-2_wallet-a")).toBe(
      "atlantic-release-2_wallet-a",
    );
  });

  it("reads Ignition addresses from the selected deployment ID", () => {
    expect(
      getIgnitionAddressesPath("C:\\repo\\packages\\contracts", "atlantic-release-2"),
    ).toBe(
      join(
        "C:\\repo\\packages\\contracts",
        "ignition",
        "deployments",
        "atlantic-release-2",
        "deployed_addresses.json",
      ),
    );
  });

  it.each(["atlantic/release-2", "../atlantic", "2-atlantic", "atlantic release"])(
    "rejects unsafe deployment ID %s",
    (deploymentId) => {
      expect(() => resolveAtlanticDeploymentId(deploymentId)).toThrow(
        /deployment id/i,
      );
    },
  );

  it("publishes atomically in the target directory", () => {
    const directory = mkdtempSync(join(tmpdir(), "pharos-atomic-success-"));
    const target = join(directory, "atlantic.json");

    try {
      writeFileAtomic(target, "first");
      writeFileAtomic(target, "second");

      expect(readFileSync(target, "utf8")).toBe("second");
      expect(readdirSync(directory)).toEqual(["atlantic.json"]);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it("cleans the same-directory temp file when rename fails", () => {
    const directory = mkdtempSync(join(tmpdir(), "pharos-atomic-failure-"));
    const targetDirectory = join(directory, "atlantic.json");
    mkdirSync(targetDirectory, { recursive: true });

    try {
      expect(() => writeFileAtomic(targetDirectory, "not published")).toThrow();
      expect(readdirSync(directory)).toEqual(["atlantic.json"]);
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });
});
