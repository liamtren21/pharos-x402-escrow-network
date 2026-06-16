import { existsSync, readFileSync } from "node:fs";
import { dirname, join, parse, resolve } from "node:path";
import { spawnSync } from "node:child_process";

import {
  ATLANTIC_CHAIN_ID,
  ATLANTIC_EXPLORER_URL,
  ATLANTIC_RPC_URL,
  parseDeploymentManifest,
  parseRelease2DeploymentManifest,
  parseRelease3ADeploymentManifest,
} from "@pharos-escrow/deployment";

export const DEFAULT_GATEWAY_URL =
  "https://pharos-x402-gateway.maixuancanh-pharos.workers.dev";

export type OutputFormat = "text" | "json";

export interface CommandContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
  fetch: typeof fetch;
  spawnSync: typeof spawnSync;
  stdout: Pick<NodeJS.WriteStream, "write">;
  stderr: Pick<NodeJS.WriteStream, "write">;
}

export interface CommandResult {
  status: number;
  output?: unknown;
}

export function defaultContext(): CommandContext {
  return {
    cwd: findWorkspaceRoot(process.cwd()),
    env: process.env,
    fetch,
    spawnSync,
    stdout: process.stdout,
    stderr: process.stderr,
  };
}

export function findWorkspaceRoot(start: string): string {
  let current = resolve(start);
  const root = parse(current).root;
  while (true) {
    const packageJson = join(current, "package.json");
    if (existsSync(packageJson)) {
      try {
        const parsed = JSON.parse(readFileSync(packageJson, "utf8")) as {
          workspaces?: unknown;
        };
        if (Array.isArray(parsed.workspaces)) return current;
      } catch {
        // Keep walking upward if this package.json is not readable JSON.
      }
    }
    if (current === root) return resolve(start);
    current = dirname(current);
  }
}

export function parseFlags(args: string[]) {
  const flags = new Map<string, string | boolean>();
  const positionals: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    const [rawName, inlineValue] = arg.slice(2).split("=", 2);
    if (inlineValue !== undefined) {
      flags.set(rawName, inlineValue);
      continue;
    }
    const next = args[index + 1];
    if (next && !next.startsWith("--")) {
      flags.set(rawName, next);
      index++;
    } else {
      flags.set(rawName, true);
    }
  }
  return { flags, positionals };
}

export function flagString(
  flags: Map<string, string | boolean>,
  name: string,
  fallback?: string,
): string | undefined {
  const value = flags.get(name);
  return typeof value === "string" ? value : fallback;
}

export function outputFormat(flags: Map<string, string | boolean>): OutputFormat {
  return flags.has("json") ? "json" : "text";
}

export function readJsonFile(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function loadDeployments(cwd: string) {
  const release1Path = join(cwd, "deployments", "atlantic.json");
  const release2Path = join(cwd, "deployments", "atlantic-release2.json");
  const release3APath = join(cwd, "deployments", "atlantic-release3a.json");
  return {
    release1: existsSync(release1Path)
      ? parseDeploymentManifest(readJsonFile(release1Path))
      : null,
    release2: existsSync(release2Path)
      ? parseRelease2DeploymentManifest(readJsonFile(release2Path))
      : null,
    release3A: existsSync(release3APath)
      ? parseRelease3ADeploymentManifest(readJsonFile(release3APath))
      : null,
  };
}

export function deploymentSummary(cwd: string) {
  const deployments = loadDeployments(cwd);
  return {
    chain: {
      id: ATLANTIC_CHAIN_ID,
      rpcUrl: ATLANTIC_RPC_URL,
      explorerUrl: ATLANTIC_EXPLORER_URL,
    },
    releases: {
      release1: deployments.release1
        ? {
            status: "available",
            manager: deployments.release1.core.manager,
            registry: deployments.release1.core.registry,
            vault: deployments.release1.core.vault,
            receipts: deployments.release1.core.receipts,
          }
        : { status: "missing" },
      release2: deployments.release2
        ? {
            status: "available",
            deploymentBlock: deployments.release2.deploymentBlock,
            agents: deployments.release2.release2.agents,
            reputation: deployments.release2.release2.reputation,
            gateway: deployments.release2.services.workerUrl,
          }
        : { status: "missing" },
      release3A: deployments.release3A
        ? {
            status: "available",
            deploymentId: deployments.release3A.deploymentId,
            deploymentBlock: deployments.release3A.deploymentBlock,
            manager: deployments.release3A.core.manager,
            dispute: deployments.release3A.modules.dispute,
          }
        : { status: "missing" },
    },
  };
}

export async function fetchJson(
  ctx: Pick<CommandContext, "fetch">,
  url: string,
): Promise<{ status: number; ok: boolean; body: unknown }> {
  const response = await ctx.fetch(url);
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, ok: response.ok, body };
}

export function render(value: unknown, format: OutputFormat): string {
  if (format === "json") return `${JSON.stringify(value, null, 2)}\n`;
  if (typeof value === "string") return `${value}\n`;
  return `${JSON.stringify(value, null, 2)}\n`;
}

const runnableScripts = new Map<string, string>([
  ["build", "build"],
  ["build:web", "build -w @pharos-escrow/web"],
  ["test", "test"],
  ["test:contracts", "test:contracts"],
  ["check:atlantic", "check:atlantic"],
  ["check:release2", "check:release2:atlantic"],
  ["check:release3a", "check:release3a:atlantic"],
  ["acceptance:atlantic", "acceptance:atlantic"],
  ["acceptance:release2", "acceptance:release2:atlantic"],
  ["acceptance:release3a", "acceptance:release3a:atlantic"],
]);

export function listRunnableScripts() {
  return Array.from(runnableScripts, ([alias, script]) => ({ alias, script }));
}

export function runAllowedScript(ctx: CommandContext, alias: string): CommandResult {
  const script = runnableScripts.get(alias);
  if (!script) {
    return {
      status: 2,
      output: {
        error: "unknown_script",
        available: listRunnableScripts(),
      },
    };
  }
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = ctx.spawnSync(npm, ["run", ...script.split(" ")], {
    cwd: resolve(ctx.cwd),
    env: ctx.env,
    stdio: "inherit",
  });
  return { status: result.status ?? 1 };
}
