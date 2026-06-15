import { describe, expect, it, vi } from "vitest";

import {
  createRateLimitedFetch,
  mapRpcSequentially,
  retryRateLimitedRpc,
} from "../src/rpc.js";

describe("rate-limited RPC helpers", () => {
  it("retries transient public RPC limits with backoff", async () => {
    const request = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("cu limit exceeded; Request too fast per second"))
      .mockResolvedValue("ok");
    const sleep = vi.fn<() => Promise<void>>().mockResolvedValue();

    await expect(
      retryRateLimitedRpc(request, { sleep, baseDelayMs: 25 }),
    ).resolves.toBe("ok");
    expect(request).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(25);
  });

  it("does not retry unrelated failures", async () => {
    const request = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("revert"));

    await expect(retryRateLimitedRpc(request)).rejects.toThrow("revert");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("maps RPC work sequentially with spacing", async () => {
    const calls: number[] = [];
    const sleep = vi.fn<() => Promise<void>>().mockResolvedValue();

    const values = await mapRpcSequentially(
      [1, 2, 3],
      async (value) => {
        calls.push(value);
        return value * 2;
      },
      { sleep, spacingMs: 10 },
    );

    expect(values).toEqual([2, 4, 6]);
    expect(calls).toEqual([1, 2, 3]);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("retries JSON-RPC quota errors returned with HTTP 200", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          jsonrpc: "2.0",
          id: 1,
          error: { code: -32000, message: "cu limit exceeded; Request too fast per second" },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ jsonrpc: "2.0", id: 1, result: "0x1" }),
      );
    const sleep = vi.fn<() => Promise<void>>().mockResolvedValue();
    const limitedFetch = createRateLimitedFetch({
      fetchFn,
      sleep,
      spacingMs: 0,
      baseDelayMs: 10,
    });

    const response = await limitedFetch("https://rpc.example", {
      method: "POST",
      body: "{}",
    });

    await expect(response.json()).resolves.toMatchObject({ result: "0x1" });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(10);
  });
});
