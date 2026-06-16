import { describe, expect, it, vi } from "vitest";

import { X402GatewayClient } from "../src/index.js";

const challenge = {
  schema: "pharos.x402.challenge.v1" as const,
  chainId: 688689,
  resource: "/v1/protected/job",
  termsHash: `0x${"11".repeat(32)}` as const,
  expiresAt: 2_000_000_000,
  nonce: `0x${"22".repeat(32)}` as const,
};

describe("Release 2 SDK", () => {
  it("negotiates x402 and requests a protected resource", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json(
          { challenge, challengeHash: `0x${"33".repeat(32)}` },
          { status: 402 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ authorized: true }));
    const client = new X402GatewayClient("https://gateway.example", request);
    const issued = await client.challenge(challenge.resource, challenge.termsHash);
    const response = await client.protectedResource(
      challenge.resource,
      issued.challenge,
      issued.challengeHash,
    );

    expect(response.status).toBe(200);
    expect(request).toHaveBeenCalledTimes(2);
  });
});
