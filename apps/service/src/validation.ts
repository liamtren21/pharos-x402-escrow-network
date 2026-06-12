import { ATLANTIC_CHAIN_ID } from "@pharos-escrow/deployment";
import { getAddress, isAddress, isHash, type Address, type Hash } from "viem";

export const supportedActions = ["create", "accept", "start", "submit", "verify"] as const;
export type SupportedAction = (typeof supportedActions)[number];

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface ActionRequest {
  chainId: unknown;
  manager: unknown;
  action: unknown;
  jobId?: unknown;
}

export function validateActionRequest(
  value: ActionRequest,
  configuredManager: Address,
): { chainId: typeof ATLANTIC_CHAIN_ID; manager: Address; action: SupportedAction; jobId?: Hash } {
  if (value.chainId !== ATLANTIC_CHAIN_ID) {
    throw new ApiError(400, "INVALID_CHAIN", `Request chainId must be Pharos Atlantic ${ATLANTIC_CHAIN_ID}`);
  }
  if (
    typeof value.manager !== "string" ||
    !isAddress(value.manager) ||
    getAddress(value.manager) !== getAddress(configuredManager)
  ) {
    throw new ApiError(400, "INVALID_MANAGER", "Request manager does not match the configured JobManager");
  }
  if (!supportedActions.includes(value.action as SupportedAction)) {
    throw new ApiError(400, "UNSUPPORTED_ACTION", "Request action is not supported");
  }
  if (value.action !== "create" && (typeof value.jobId !== "string" || !isHash(value.jobId))) {
    throw new ApiError(400, "INVALID_JOB_ID", "jobId must be a bytes32 hex value");
  }
  return value as ReturnType<typeof validateActionRequest>;
}

export function asApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError(500, "INTERNAL_ERROR", "Service action failed");
}
