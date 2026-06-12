import { describe, expect, it, vi } from "vitest";
import { ensureAtlantic } from "../src/wallet";

describe("Atlantic wallet boundary", () => {
  it("adds Atlantic when MetaMask does not know the chain", async () => {
    const request = vi.fn().mockRejectedValueOnce({ code: 4902 }).mockResolvedValueOnce(null);
    await ensureAtlantic({ request } as never);
    expect(request).toHaveBeenNthCalledWith(2, expect.objectContaining({ method: "wallet_addEthereumChain" }));
  });
});
