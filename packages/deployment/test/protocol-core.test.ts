import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const repositoryFile = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../../..", path), "utf8");

describe("ProtocolCore deployment parameters", () => {
  it("enforces one service wallet for treasury and direct-hire worker", () => {
    const moduleSource = repositoryFile(
      "packages/contracts/ignition/modules/ProtocolCore.ts",
    );
    const localParameters = JSON.parse(
      repositoryFile("packages/contracts/ignition/parameters/local.json"),
    ) as { ProtocolCore: Record<string, unknown> };
    const atlanticDeploySource = repositoryFile("scripts/deploy-atlantic.ts");

    expect(moduleSource).toContain('module.getParameter("serviceWallet")');
    expect(moduleSource).not.toContain('module.getParameter("treasury")');
    expect(moduleSource).not.toContain('module.getParameter("worker")');
    expect(Object.keys(localParameters.ProtocolCore).sort()).toEqual([
      "expectedArtifactHash",
      "serviceWallet",
    ]);
    expect(atlanticDeploySource).toContain("serviceWallet: account.address");
    expect(atlanticDeploySource).not.toContain("treasury: account.address");
    expect(atlanticDeploySource).not.toContain("worker: account.address");
  });
});
