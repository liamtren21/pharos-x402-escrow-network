import { describe, expect, it, vi } from "vitest";

import { runCli } from "../src/index.js";
import type { CommandContext } from "../src/core.js";

function context(): CommandContext & { out: string; err: string } {
  const ctx = {
    cwd: process.cwd(),
    env: {},
    fetch: vi.fn(),
    spawnSync: vi.fn(),
    out: "",
    err: "",
    stdout: {
      write(chunk: string) {
        ctx.out += chunk;
        return true;
      },
    },
    stderr: {
      write(chunk: string) {
        ctx.err += chunk;
        return true;
      },
    },
  };
  return ctx as unknown as CommandContext & { out: string; err: string };
}

describe("pharos-escrow cli", () => {
  it("lists allowed scripts without running arbitrary commands", async () => {
    const ctx = context();
    const result = await runCli(["scripts", "--json"], ctx);
    expect(result.status).toBe(0);
    expect(JSON.parse(ctx.out)).toContainEqual({
      alias: "build:web",
      script: "build -w @pharos-escrow/web",
    });
  });

  it("proxies gateway health as json", async () => {
    const ctx = context();
    ctx.fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const result = await runCli(["gateway", "health", "--json"], ctx);
    expect(result.status).toBe(0);
    expect(ctx.fetch).toHaveBeenCalledWith(expect.stringContaining("/v1/health"));
    expect(JSON.parse(ctx.out).body).toEqual({ ok: true });
  });
});
