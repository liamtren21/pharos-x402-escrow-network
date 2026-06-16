import {
  DEFAULT_GATEWAY_URL,
  deploymentSummary,
  fetchJson,
  findWorkspaceRoot,
  listRunnableScripts,
} from "@pharos-escrow/cli";

export interface ToolContext {
  cwd: string;
  fetch: typeof fetch;
}

export function defaultToolContext(): ToolContext {
  return {
    cwd: findWorkspaceRoot(process.cwd()),
    fetch,
  };
}

export function textContent(value: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(value, null, 2),
      },
    ],
  };
}

export function createPharosTools(ctx: ToolContext = defaultToolContext()) {
  return {
    getReleaseStatus() {
      return textContent(deploymentSummary(ctx.cwd));
    },
    listDeployments() {
      return textContent(deploymentSummary(ctx.cwd).releases);
    },
    async checkGatewayHealth(gatewayUrl = DEFAULT_GATEWAY_URL) {
      return textContent(
        await fetchJson(ctx, `${gatewayUrl.replace(/\/$/, "")}/v1/health`),
      );
    },
    async queryDisputes(gatewayUrl = DEFAULT_GATEWAY_URL, jobId?: string) {
      const path = jobId ? `/v1/disputes/${jobId}` : "/v1/disputes";
      return textContent(await fetchJson(ctx, `${gatewayUrl.replace(/\/$/, "")}${path}`));
    },
    listAllowedScripts() {
      return textContent(listRunnableScripts());
    },
  };
}
