#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { realpathSync } from "node:fs";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { DEFAULT_GATEWAY_URL } from "@pharos-escrow/cli";
import { createPharosTools, defaultToolContext } from "./tools.js";

export function createServer() {
  const server = new McpServer({
    name: "pharos-x402-escrow-network",
    version: "0.1.0",
  });
  const tools = createPharosTools(defaultToolContext());

  server.tool(
    "get_release_status",
    "Return the Pharos Atlantic release summary from local deployment manifests.",
    {},
    () => tools.getReleaseStatus(),
  );

  server.tool(
    "list_deployments",
    "Return available Release 1, Release 2, and Release 3A deployment addresses.",
    {},
    () => tools.listDeployments(),
  );

  server.tool(
    "check_gateway_health",
    "Call the public gateway /v1/health endpoint.",
    {
      gatewayUrl: z.string().url().default(DEFAULT_GATEWAY_URL),
    },
    ({ gatewayUrl }) => tools.checkGatewayHealth(gatewayUrl),
  );

  server.tool(
    "query_disputes",
    "Query the public gateway dispute list or one dispute by job id.",
    {
      gatewayUrl: z.string().url().default(DEFAULT_GATEWAY_URL),
      jobId: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional(),
    },
    ({ gatewayUrl, jobId }) => tools.queryDisputes(gatewayUrl, jobId),
  );

  server.tool(
    "list_allowed_scripts",
    "List npm script aliases the CLI is allowed to run.",
    {},
    () => tools.listAllowedScripts(),
  );

  return server;
}

export async function startServer() {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}

if (
  process.argv[1]
  && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
) {
  await startServer();
}
