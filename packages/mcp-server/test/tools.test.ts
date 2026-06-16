import { describe, expect, it, vi } from "vitest";

import { createPharosTools } from "../src/tools.js";

describe("pharos mcp tools", () => {
  it("returns release status as MCP text content", () => {
    const tools = createPharosTools({ cwd: process.cwd(), fetch });
    const result = tools.getReleaseStatus();
    expect(result.content[0]?.type).toBe("text");
    expect(JSON.parse(result.content[0]!.text).chain.id).toBe(688689);
  });

  it("queries gateway health through the configured fetch", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, release: "3A" }), { status: 200 }),
    );
    const tools = createPharosTools({ cwd: process.cwd(), fetch: fetchMock as typeof fetch });
    const result = await tools.checkGatewayHealth("https://example.com");
    expect(fetchMock).toHaveBeenCalledWith("https://example.com/v1/health");
    expect(JSON.parse(result.content[0]!.text).body).toEqual({ ok: true, release: "3A" });
  });
});
