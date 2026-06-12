import { describe, expect, it, vi } from "vitest";

import { createRequestHandler } from "../src/server.js";

const secret = `0x${"11".repeat(32)}`;
const jobId = `0x${"12".repeat(32)}`;
const manager = "0x2222222222222222222222222222222222222222";

const actions = {
  configuredManager: manager,
  health: vi.fn(async () => ({
    ok: true as const,
    chainId: 688689,
    serviceWallet: "0x1111111111111111111111111111111111111111",
    manager,
    registry: "0x3333333333333333333333333333333333333333",
    verifier: "0x8888888888888888888888888888888888888888",
    balance: "10",
  })),
  create: vi.fn(async () => ({ jobId })),
  accept: vi.fn(async () => ({ transactionHash: `0x${"31".repeat(32)}` })),
  start: vi.fn(async () => ({ transactionHash: `0x${"32".repeat(32)}` })),
  submit: vi.fn(async () => ({ transactionHash: `0x${"33".repeat(32)}` })),
  verify: vi.fn(async () => ({ transactionHash: `0x${"34".repeat(32)}` })),
};

describe("request handler", () => {
  it("health exposes safe addresses and balance without secrets", async () => {
    process.env.TEST_ONLY_SECRET = secret;
    const response = await createRequestHandler(actions)(
      new Request("http://service/health"),
    );
    const body = await response.text();
    delete process.env.TEST_ONLY_SECRET;

    expect(response.status).toBe(200);
    expect(body).toContain(manager);
    expect(body).not.toContain(secret);
    expect(body).not.toContain("TEST_ONLY_SECRET");
  });

  it("returns structured safe validation errors", async () => {
    const response = await createRequestHandler(actions)(
      new Request(`http://service/jobs/${jobId}/accept`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chainId: 1, manager, action: "accept", secret }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      ok: false,
      code: "INVALID_CHAIN",
      message: "Request chainId must be Pharos Atlantic 688689",
    });
  });

  it("rejects a manager other than the configured JobManager", async () => {
    const response = await createRequestHandler(actions)(
      new Request(`http://service/jobs/${jobId}/accept`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chainId: 688689,
          manager: "0x3333333333333333333333333333333333333333",
          action: "accept",
        }),
      }),
    );

    expect(await response.json()).toMatchObject({ ok: false, code: "INVALID_MANAGER" });
  });

  it.each([
    ["/jobs/not-a-job-id/accept", "accept", "INVALID_JOB_ID"],
    [`/jobs/${jobId}/delete`, "delete", "UNSUPPORTED_ACTION"],
  ])("returns a specific validation error for %s", async (path, action, code) => {
    const response = await createRequestHandler(actions)(
      new Request(`http://service${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chainId: 688689, manager, action }),
      }),
    );

    expect(await response.json()).toMatchObject({ ok: false, code });
  });
});
