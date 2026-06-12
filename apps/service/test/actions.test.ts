import { describe, expect, it, vi } from "vitest";

import { createServiceActions, type ServiceBackend } from "../src/actions.js";

const serviceWallet = "0x1111111111111111111111111111111111111111";
const manager = "0x2222222222222222222222222222222222222222";
const verifier = "0x8888888888888888888888888888888888888888";
const jobId = `0x${"12".repeat(32)}` as const;
const expectedArtifactHash = `0x${"22".repeat(32)}` as const;

const config = {
  chainId: 688689,
  rpcUrl: "https://rpc.example",
  port: 8787,
  serviceWallet,
  manager,
  registry: "0x3333333333333333333333333333333333333333",
  verifier,
  expectedArtifactHash,
};

function backend(overrides: Partial<ServiceBackend> = {}): ServiceBackend {
  return {
    getBalance: vi.fn(async () => 10n),
    getJob: vi.fn(async () => ({
      worker: serviceWallet,
      state: 3,
      modulesFrozen: true,
      verifier,
      workDeadline: 4_000_000_000,
    })),
    getAssignmentAccepted: vi.fn(async () => false),
    create: vi.fn(async () => jobId),
    accept: vi.fn(async () => `0x${"31".repeat(32)}`),
    start: vi.fn(async () => `0x${"32".repeat(32)}`),
    submit: vi.fn(async () => `0x${"33".repeat(32)}`),
    verify: vi.fn(async () => `0x${"34".repeat(32)}`),
    ...overrides,
  };
}

describe("service actions", () => {
  it("health exposes safe public addresses and balance", async () => {
    const health = await createServiceActions(config, backend()).health();
    expect(health).toMatchObject({
      serviceWallet,
      manager,
      registry: config.registry,
      verifier,
      balance: "10",
    });
    expect(health).not.toHaveProperty("rpcUrl");
  });

  it("rejects a job whose frozen worker is not the service wallet", async () => {
    const actions = createServiceActions(config, backend({
      getJob: vi.fn(async () => ({
        worker: "0xdddddddddddddddddddddddddddddddddddddddd",
        state: 3,
        modulesFrozen: true,
        verifier,
        workDeadline: 4_000_000_000,
      })),
    }));

    await expect(actions.accept(jobId)).rejects.toMatchObject({ code: "WORKER_MISMATCH" });
  });

  it.each([
    ["accept", 2, "Funded"],
    ["start", 4, "Funded"],
    ["submit", 3, "InProgress"],
    ["verify", 4, "Submitted"],
  ] as const)("requires prerequisite state for %s", async (action, state, label) => {
    const actions = createServiceActions(config, backend({
      getJob: vi.fn(async () => ({ worker: serviceWallet, state, modulesFrozen: true, verifier, workDeadline: 4_000_000_000 })),
    }));

    await expect(actions[action](jobId)).rejects.toMatchObject({
      code: "INVALID_JOB_STATE",
      message: expect.stringContaining(label),
    });
  });

  it("requires accepted assignment before start", async () => {
    const actions = createServiceActions(config, backend());
    await expect(actions.start(jobId)).rejects.toMatchObject({
      code: "ASSIGNMENT_NOT_ACCEPTED",
    });
  });

  it("rejects expired work before a worker write", async () => {
    const accept = vi.fn(async () => `0x${"31".repeat(32)}` as const);
    const actions = createServiceActions(config, backend({
      getJob: vi.fn(async () => ({
        worker: serviceWallet,
        state: 3,
        modulesFrozen: true,
        verifier,
        workDeadline: 1,
      })),
      accept,
    }));

    await expect(actions.accept(jobId)).rejects.toMatchObject({ code: "WORK_DEADLINE_PASSED" });
    expect(accept).not.toHaveBeenCalled();
  });

  it("submits the configured verifier-compatible artifact hash", async () => {
    const submit = vi.fn(async () => `0x${"33".repeat(32)}` as const);
    const actions = createServiceActions(config, backend({
      getJob: vi.fn(async () => ({ worker: serviceWallet, state: 4, modulesFrozen: true, verifier, workDeadline: 4_000_000_000 })),
      submit,
    }));

    await actions.submit(jobId);
    expect(submit).toHaveBeenCalledWith(jobId, expectedArtifactHash);
  });
});
