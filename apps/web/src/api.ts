import type { Address, Hash, Hex } from "viem";
import type { JobTerms } from "@pharos-escrow/protocol";
import type { DashboardConfig } from "./config";

export class ServiceApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export function createServiceApi(config: DashboardConfig) {
  async function post(path: string, body: Record<string, unknown>) {
    const response = await fetch(`${config.serviceUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.serviceToken}` },
      body: JSON.stringify({ chainId: config.chainId, manager: config.core.manager, ...body }),
    });
    const result = await response.json() as { ok: boolean; code?: string; message?: string; jobId?: Hash; transactionHash?: Hash };
    if (!response.ok || !result.ok) throw new ServiceApiError(result.code || "SERVICE_ERROR", result.message || "Service request failed");
    return result;
  }
  return {
    health: async () => {
      const response = await fetch(`${config.serviceUrl}/health`);
      if (!response.ok) throw new ServiceApiError("SERVICE_OFFLINE", "Service wallet API is unavailable");
      return response.json();
    },
    create: (input: { terms: JobTerms; client: Address; nonce: bigint; deadline: number; signature: Hex }) =>
      post("/jobs/create", { action: "create", ...input, nonce: input.nonce.toString() }),
    action: (jobId: Hash, action: "accept" | "start" | "submit" | "verify") =>
      post(`/jobs/${jobId}/${action}`, { action }),
  };
}
