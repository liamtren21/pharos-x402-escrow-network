import { afterEach, describe, expect, it, vi } from "vitest";
import { createServiceApi, ServiceApiError } from "../src/api";

const config = { serviceUrl: "http://service", serviceToken: "token", chainId: 688689, core: { manager: "0x1111111111111111111111111111111111111111" } } as never;
afterEach(() => vi.unstubAllGlobals());
describe("service API", () => {
  it("maps structured service errors to visible error objects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "INVALID_JOB_STATE", message: "Job must be Funded" }), { status: 409 })));
    await expect(createServiceApi(config).action(`0x${"11".repeat(32)}`, "accept")).rejects.toEqual(new ServiceApiError("INVALID_JOB_STATE", "Job must be Funded"));
  });
});
