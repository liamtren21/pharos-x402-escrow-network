import type { X402Challenge } from "@pharos-escrow/protocol";

export class X402GatewayClient {
  constructor(
    private readonly gatewayUrl: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  async challenge(resource: string, termsHash: `0x${string}`) {
    const response = await this.request(`${this.gatewayUrl}/v1/x402/challenge`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ resource, termsHash }),
    });
    if (response.status !== 402) throw new Error(`Expected HTTP 402, received ${response.status}`);
    return (await response.json()) as {
      challenge: X402Challenge;
      challengeHash: `0x${string}`;
    };
  }

  async protectedResource(
    resource: string,
    challenge: X402Challenge,
    challengeHash: `0x${string}`,
  ): Promise<Response> {
    return this.request(`${this.gatewayUrl}${resource}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challenge, challengeHash }),
    });
  }
}
