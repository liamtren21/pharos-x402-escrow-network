import { beforeEach, describe, expect, it, vi } from "vitest";

import { createHttpServer, createRequestHandler } from "../src/server.js";

const secret = `0x${"11".repeat(32)}`;
const jobId = `0x${"12".repeat(32)}`;
const manager = "0x2222222222222222222222222222222222222222";
const apiToken = "public-demo-abuse-token";
const options = {
  allowedOrigin: "http://localhost:5173",
  apiToken,
  rateLimitMax: 10,
  rateLimitWindowMs: 60_000,
};
const postHeaders = {
  "content-type": "application/json",
  authorization: `Bearer ${apiToken}`,
};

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
  beforeEach(() => vi.clearAllMocks());

  it("health exposes safe addresses and balance without secrets", async () => {
    process.env.TEST_ONLY_SECRET = secret;
    const response = await createRequestHandler(actions, options)(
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
    const response = await createRequestHandler(actions, options)(
      new Request(`http://service/jobs/${jobId}/accept`, {
        method: "POST",
        headers: postHeaders,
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
    const response = await createRequestHandler(actions, options)(
      new Request(`http://service/jobs/${jobId}/accept`, {
        method: "POST",
        headers: postHeaders,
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
    const response = await createRequestHandler(actions, options)(
      new Request(`http://service${path}`, {
        method: "POST",
        headers: postHeaders,
        body: JSON.stringify({ chainId: 688689, manager, action }),
      }),
    );

    expect(await response.json()).toMatchObject({ ok: false, code });
  });

  it("handles allowed browser preflight with narrowly scoped CORS headers", async () => {
    const response = await createRequestHandler(actions, options)(
      new Request("http://service/jobs/create", {
        method: "OPTIONS",
        headers: {
          origin: "http://localhost:5173",
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type, authorization",
        },
      }),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(response.headers.get("access-control-allow-methods")).toBe("GET, POST, OPTIONS");
    expect(response.headers.get("access-control-allow-headers")).toBe("Content-Type, Authorization");
    expect(response.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("rejects browser preflight from any other origin", async () => {
    const response = await createRequestHandler(actions, options)(
      new Request("http://service/jobs/create", {
        method: "OPTIONS",
        headers: { origin: "https://evil.example" },
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "CORS_ORIGIN_DENIED" });
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it.each([
    ["DELETE", "content-type"],
    ["POST", "x-custom-header"],
  ])("rejects preflight requesting %s with %s", async (method, headers) => {
    const response = await createRequestHandler(actions, options)(
      new Request("http://service/jobs/create", {
        method: "OPTIONS",
        headers: {
          origin: "http://localhost:5173",
          "access-control-request-method": method,
          "access-control-request-headers": headers,
        },
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "CORS_PREFLIGHT_DENIED" });
  });

  it("adds CORS headers to allowed-origin API responses", async () => {
    const response = await createRequestHandler(actions, options)(
      new Request("http://service/health", {
        headers: { origin: "http://localhost:5173" },
      }),
    );

    expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(response.headers.get("vary")).toContain("Origin");
  });

  it.each([
    [
      "disallowed origin",
      { ...postHeaders, origin: "https://evil.example" },
      "CORS_ORIGIN_DENIED",
      403,
    ],
    [
      "non-JSON content type",
      { ...postHeaders, "content-type": "text/plain" },
      "UNSUPPORTED_MEDIA_TYPE",
      415,
    ],
    [
      "missing bearer token",
      { "content-type": "application/json" },
      "UNAUTHORIZED",
      401,
    ],
  ])("rejects %s before action execution", async (_label, headers, code, status) => {
    const response = await createRequestHandler(actions, options)(
      new Request(`http://service/jobs/${jobId}/accept`, {
        method: "POST",
        headers,
        body: JSON.stringify({ chainId: 688689, manager, action: "accept" }),
      }),
      "127.0.0.1",
    );

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
    expect(actions.accept).not.toHaveBeenCalled();
  });

  it("rate limits authenticated POST requests per IP and token before action execution", async () => {
    const handler = createRequestHandler(actions, {
      ...options,
      rateLimitMax: 1,
    });
    const request = () => new Request(`http://service/jobs/${jobId}/accept`, {
      method: "POST",
      headers: postHeaders,
      body: JSON.stringify({ chainId: 688689, manager, action: "accept" }),
    });

    expect((await handler(request(), "127.0.0.1")).status).toBe(200);
    const limited = await handler(request(), "127.0.0.1");
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ code: "RATE_LIMITED" });
    expect(actions.accept).toHaveBeenCalledTimes(1);
  });
});

describe("Node HTTP boundary", () => {
  it("rejects JSON request bodies larger than 64 KiB with a structured 413", async () => {
    const server = createHttpServer(actions, options);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("Expected TCP address");

    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/jobs/create`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiToken}`,
          origin: "http://localhost:5173",
        },
        body: JSON.stringify({ padding: "x".repeat(65_536) }),
      });

      expect(response.status).toBe(413);
      expect(await response.json()).toEqual({
        ok: false,
        code: "REQUEST_BODY_TOO_LARGE",
        message: "Request body must not exceed 65536 bytes",
      });
      expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => error ? reject(error) : resolve()),
      );
    }
  });
});
