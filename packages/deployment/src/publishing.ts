import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

export const DEFAULT_ATLANTIC_DEPLOYMENT_ID = "atlantic-release-1";

const safeDeploymentId = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

export function resolveAtlanticDeploymentId(value: string | undefined): string {
  const deploymentId = value ?? DEFAULT_ATLANTIC_DEPLOYMENT_ID;
  if (!safeDeploymentId.test(deploymentId)) {
    throw new Error(
      "Deployment ID from PHAROS_DEPLOYMENT_ID must start with a letter and contain only letters, numbers, dashes, or underscores",
    );
  }
  return deploymentId;
}

export function getIgnitionAddressesPath(
  contractsDirectory: string,
  deploymentId: string,
): string {
  return join(
    contractsDirectory,
    "ignition",
    "deployments",
    resolveAtlanticDeploymentId(deploymentId),
    "deployed_addresses.json",
  );
}

export function writeFileAtomic(filePath: string, contents: string): void {
  const target = resolve(filePath);
  const directory = dirname(target);
  const temp = join(directory, `.${basename(target)}.${process.pid}.${randomUUID()}.tmp`);

  mkdirSync(directory, { recursive: true });
  try {
    writeFileSync(temp, contents, { encoding: "utf8", flag: "wx" });
    renameSync(temp, target);
  } finally {
    rmSync(temp, { force: true });
  }
}
