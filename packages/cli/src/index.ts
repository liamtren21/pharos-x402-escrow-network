#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { realpathSync } from "node:fs";

import {
  DEFAULT_GATEWAY_URL,
  defaultContext,
  deploymentSummary,
  fetchJson,
  flagString,
  listRunnableScripts,
  outputFormat,
  parseFlags,
  render,
  runAllowedScript,
  type CommandContext,
  type CommandResult,
} from "./core.js";

export {
  DEFAULT_GATEWAY_URL,
  deploymentSummary,
  fetchJson,
  findWorkspaceRoot,
  listRunnableScripts,
} from "./core.js";
export type { CommandContext, CommandResult } from "./core.js";

const help = `pharos-escrow

Usage:
  pharos-escrow status [--json]
  pharos-escrow deployments [--json]
  pharos-escrow gateway health [--gateway URL] [--json]
  pharos-escrow gateway disputes [--gateway URL] [--job JOB_ID] [--json]
  pharos-escrow run <alias>
  pharos-escrow scripts [--json]

Aliases:
  pharos is also installed as an alias for pharos-escrow.
`;

export async function runCli(
  argv: string[],
  ctx: CommandContext = defaultContext(),
): Promise<CommandResult> {
  const [command, subcommand, ...rest] = argv;
  const parsed = parseFlags(rest);
  const format = outputFormat(parsed.flags);

  if (!command || command === "help" || command === "--help" || command === "-h") {
    ctx.stdout.write(help);
    return { status: 0 };
  }

  if (command === "status" || command === "deployments") {
    const summary = deploymentSummary(ctx.cwd);
    ctx.stdout.write(render(summary, format));
    return { status: 0, output: summary };
  }

  if (command === "gateway") {
    const gateway = flagString(parsed.flags, "gateway", DEFAULT_GATEWAY_URL)!;
    if (subcommand === "health") {
      const result = await fetchJson(ctx, `${gateway.replace(/\/$/, "")}/v1/health`);
      ctx.stdout.write(render(result, format));
      return { status: result.ok ? 0 : 1, output: result };
    }
    if (subcommand === "disputes") {
      const job = flagString(parsed.flags, "job");
      const path = job ? `/v1/disputes/${job}` : "/v1/disputes";
      const result = await fetchJson(ctx, `${gateway.replace(/\/$/, "")}${path}`);
      ctx.stdout.write(render(result, format));
      return { status: result.ok ? 0 : 1, output: result };
    }
  }

  if (command === "scripts") {
    const scripts = listRunnableScripts();
    ctx.stdout.write(render(scripts, format));
    return { status: 0, output: scripts };
  }

  if (command === "run") {
    const alias = subcommand;
    if (!alias) {
      ctx.stderr.write("Missing script alias. Run `pharos-escrow scripts`.\n");
      return { status: 2 };
    }
    const result = runAllowedScript(ctx, alias);
    if (result.output) ctx.stderr.write(render(result.output, "json"));
    return result;
  }

  ctx.stderr.write(help);
  return { status: 2 };
}

if (
  process.argv[1]
  && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
) {
  const result = await runCli(process.argv.slice(2));
  process.exitCode = result.status;
}
