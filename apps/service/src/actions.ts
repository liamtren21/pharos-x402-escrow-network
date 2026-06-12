import { jobTermsSchema, type JobTerms } from "@pharos-escrow/protocol";
import { getAddress, isAddress, isHash, type Address, type Hash, type Hex } from "viem";

import type { ServiceConfig } from "./config.js";
import { ApiError } from "./validation.js";

export interface ServiceJob {
  client: Address;
  worker: Address;
  state: number;
  modulesFrozen: boolean;
  modules: ServiceConfig["modules"];
  workDeadline: number;
}

export interface CreateJobInput {
  terms: unknown;
  client: unknown;
  nonce: unknown;
  deadline: unknown;
  signature: unknown;
}

export interface CanonicalCreateJobInput {
  terms: JobTerms;
  client: Address;
  nonce: bigint;
  deadline: number;
  signature: Hex;
}

export interface ServiceBackend {
  assertReady?(): Promise<void>;
  getBalance(): Promise<bigint>;
  getJob(jobId: Hash): Promise<ServiceJob>;
  getAssignmentAccepted(jobId: Hash): Promise<boolean>;
  create(input: CanonicalCreateJobInput): Promise<Hash>;
  accept(jobId: Hash): Promise<Hash>;
  start(jobId: Hash): Promise<Hash>;
  submit(jobId: Hash, artifactHash: Hash): Promise<Hash>;
  verify(jobId: Hash): Promise<Hash>;
}

const stateNames = ["Draft", "Open", "Assigned", "Funded", "InProgress", "Submitted", "Verifying", "Disputed", "Settled", "Refunded", "Cancelled"];

function parseCreateInput(input: CreateJobInput): CanonicalCreateJobInput {
  const terms = jobTermsSchema.safeParse(input.terms);
  if (!terms.success) throw new ApiError(400, "INVALID_TERMS", "terms must be canonical Pharos job terms");
  if (typeof input.client !== "string" || !isAddress(input.client)) {
    throw new ApiError(400, "INVALID_CLIENT", "client must be an EVM address");
  }
  let nonce: bigint;
  try {
    nonce = BigInt(input.nonce as string | number | bigint);
  } catch {
    throw new ApiError(400, "INVALID_NONCE", "nonce must be an unsigned integer");
  }
  if (nonce < 0n) throw new ApiError(400, "INVALID_NONCE", "nonce must be an unsigned integer");
  if (!Number.isSafeInteger(input.deadline) || Number(input.deadline) <= 0) {
    throw new ApiError(400, "INVALID_DEADLINE", "deadline must be a positive safe integer");
  }
  if (typeof input.signature !== "string" || !/^0x([0-9a-fA-F]{2})+$/.test(input.signature)) {
    throw new ApiError(400, "INVALID_SIGNATURE", "signature must be non-empty hex bytes");
  }
  return {
    terms: terms.data,
    client: getAddress(input.client),
    nonce,
    deadline: Number(input.deadline),
    signature: input.signature as Hex,
  };
}

export function createServiceActions(config: ServiceConfig, backend: ServiceBackend) {
  const ready = () => backend.assertReady?.() ?? Promise.resolve();

  async function authorizedJob(
    jobId: Hash,
    expectedState: number,
    action: string,
    enforceWorkDeadline: boolean,
  ) {
    await ready();
    const job = await backend.getJob(jobId);
    if (!job.modulesFrozen) {
      throw new ApiError(409, "MODULES_NOT_FROZEN", "Job modules must be frozen before service actions");
    }
    if (getAddress(job.client) !== getAddress(config.allowedClient)) {
      throw new ApiError(403, "CLIENT_MISMATCH", "Job client does not match the configured allowed client");
    }
    if (getAddress(job.worker) !== getAddress(config.serviceWallet)) {
      throw new ApiError(403, "WORKER_MISMATCH", "Job worker does not match the configured service wallet");
    }
    for (const name of Object.keys(config.modules) as (keyof ServiceConfig["modules"])[]) {
      if (getAddress(job.modules[name]) !== getAddress(config.modules[name])) {
        throw new ApiError(403, "MODULE_SET_MISMATCH", "Job frozen modules do not match the deployment manifest");
      }
    }
    if (job.state !== expectedState) {
      throw new ApiError(409, "INVALID_JOB_STATE", `Job must be ${stateNames[expectedState]} before ${action}`);
    }
    if (enforceWorkDeadline && Math.floor(Date.now() / 1000) > job.workDeadline) {
      throw new ApiError(409, "WORK_DEADLINE_PASSED", "Job work deadline has passed");
    }
    return job;
  }

  return {
    configuredManager: config.manager,
    async health() {
      await ready();
      return {
        ok: true as const,
        chainId: config.chainId,
        serviceWallet: config.serviceWallet,
        manager: config.manager,
        registry: config.registry,
        verifier: config.modules.verifier,
        balance: (await backend.getBalance()).toString(),
      };
    },
    async create(input: CreateJobInput) {
      await ready();
      if (
        typeof input.client !== "string" ||
        !isAddress(input.client) ||
        getAddress(input.client) !== getAddress(config.allowedClient)
      ) {
        throw new ApiError(403, "CLIENT_MISMATCH", "Create client does not match the configured allowed client");
      }
      return { jobId: await backend.create(parseCreateInput(input)) };
    },
    async accept(jobId: Hash) {
      await authorizedJob(jobId, 3, "worker acceptance", true);
      if (await backend.getAssignmentAccepted(jobId)) {
        throw new ApiError(409, "ASSIGNMENT_ALREADY_ACCEPTED", "Worker assignment is already accepted");
      }
      return { transactionHash: await backend.accept(jobId) };
    },
    async start(jobId: Hash) {
      await authorizedJob(jobId, 3, "work start", true);
      if (!(await backend.getAssignmentAccepted(jobId))) {
        throw new ApiError(409, "ASSIGNMENT_NOT_ACCEPTED", "Worker must accept the assignment before work start");
      }
      return { transactionHash: await backend.start(jobId) };
    },
    async submit(jobId: Hash) {
      await authorizedJob(jobId, 4, "result submission", true);
      return { transactionHash: await backend.submit(jobId, config.expectedArtifactHash) };
    },
    async verify(jobId: Hash) {
      await authorizedJob(jobId, 5, "result verification", false);
      return { transactionHash: await backend.verify(jobId) };
    },
  };
}

export type ServiceActions = ReturnType<typeof createServiceActions>;
