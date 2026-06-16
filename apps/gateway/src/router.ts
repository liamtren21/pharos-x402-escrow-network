import { x402ChallengeSchema, type X402Challenge } from "@pharos-escrow/protocol";

import type { Env } from "./env.js";
import { scheduledIndex } from "./indexer.js";
import { readApi } from "./read-api.js";
import type { ChallengeStore } from "./x402.js";
import { authorizeChallenge, issueChallenge } from "./x402.js";

const json = (value: unknown, status = 200, headers?: HeadersInit): Response =>
  Response.json(value, { status, headers });

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "Authorization, Content-Type",
} as const;

const withCors = (response: Response): Response => {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(corsHeaders)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

export function createRouter(store: ChallengeStore, now = () => Math.floor(Date.now() / 1000)) {
  const route = async (request: Request, env: Env): Promise<Response> => {
    const { pathname } = new URL(request.url);
    if (pathname === "/v1/health" && request.method === "GET") {
      return json({ ok: true, chainId: Number(env.PHAROS_CHAIN_ID), release: "3A" });
    }
    if (pathname === "/v1/admin/indexer/run" && request.method === "POST") {
      if (
        request.headers.get("authorization") !==
        `Bearer ${env.INDEXER_ADMIN_TOKEN.trim()}`
      ) {
        return json({ error: "unauthorized" }, 401);
      }
      try {
        await scheduledIndex(env);
        return json({ indexed: true });
      } catch (error) {
        return json(
          {
            error: "indexer_failed",
            message: error instanceof Error ? error.message : "Unknown indexer error",
          },
          500,
        );
      }
    }
    if (pathname === "/v1/x402/challenge" && request.method === "POST") {
      const body = (await request.json()) as { resource?: string; termsHash?: `0x${string}` };
      if (!body.resource || !body.termsHash) return json({ error: "invalid_request" }, 400);
      const value = await issueChallenge(
        store,
        Number(env.PHAROS_CHAIN_ID),
        body.resource,
        body.termsHash,
        now(),
      );
      return json(value, 402, { "payment-required": value.challengeHash });
    }
    if (pathname === "/v1/x402/authorize" && request.method === "POST") {
      const body = (await request.json()) as {
        resource?: string;
        challenge?: X402Challenge;
        challengeHash?: `0x${string}`;
      };
      if (!body.resource || !body.challenge || !body.challengeHash) {
        return json({ error: "invalid_request" }, 400);
      }
      const challenge = x402ChallengeSchema.parse(body.challenge);
      const authorized = await authorizeChallenge(
        store,
        challenge,
        body.challengeHash,
        body.resource,
        now(),
      );
      return authorized ? json({ authorized: true }) : json({ error: "unauthorized" }, 401);
    }
    if (pathname.startsWith("/v1/protected/") && request.method === "POST") {
      const body = (await request.json()) as {
        challenge?: X402Challenge;
        challengeHash?: `0x${string}`;
      };
      if (!body.challenge || !body.challengeHash) {
        return json({ error: "payment_required" }, 402);
      }
      const authorized = await authorizeChallenge(
        store,
        x402ChallengeSchema.parse(body.challenge),
        body.challengeHash,
        pathname,
        now(),
      );
      return authorized
        ? json({ authorized: true, resource: pathname })
        : json({ error: "unauthorized" }, 401);
    }
    const readResponse = await readApi(request, env);
    if (readResponse) return readResponse;
    return json({ error: "not_found" }, 404);
  };

  return async (request: Request, env: Env): Promise<Response> => {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    return withCors(await route(request, env));
  };
}
