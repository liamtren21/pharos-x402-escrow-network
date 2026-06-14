import { afterEach, describe, expect, it, vi } from "vitest";

import type { Env } from "../src/env.js";
import { createRouter } from "../src/router.js";
import type { ChallengeStore, StoredChallenge } from "../src/x402.js";

class MemoryStore implements ChallengeStore {
  readonly values = new Map<string, StoredChallenge>();
  async create(value: StoredChallenge): Promise<void> {
    this.values.set(value.challenge.nonce, value);
  }
  async get(nonce: `0x${string}`): Promise<StoredChallenge | undefined> {
    return this.values.get(nonce);
  }
  async consume(nonce: `0x${string}`): Promise<boolean> {
    const value = this.values.get(nonce);
    if (!value || value.consumed) return false;
    value.consumed = true;
    return true;
  }
}

const env = {
  PHAROS_CHAIN_ID: "688689",
  PHAROS_RPC_URL: "https://rpc.example",
  SUPABASE_URL: "https://supabase.example",
  SUPABASE_SERVICE_ROLE_KEY: "test-only",
  WALRUS_AGGREGATOR_URL: "https://aggregator.example",
  WALRUS_PUBLISHER_URL: "https://publisher.example",
  INDEXER_MAX_BLOCKS: "100",
} satisfies Env;
const termsHash = `0x${"11".repeat(32)}` as const;
const disputeJob = `0x${"aa".repeat(32)}` as const;

describe("Release 2 gateway", () => {
  afterEach(() => vi.restoreAllMocks());

  it("serves health without exposing secrets", async () => {
    const response = await createRouter(new MemoryStore())(
      new Request("https://gateway/v1/health"),
      env,
    );
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain(env.SUPABASE_SERVICE_ROLE_KEY);
  });

  it("allows the public web demo to read the gateway cross-origin", async () => {
    const router = createRouter(new MemoryStore());
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(Response.json([])),
    );
    const health = await router(
      new Request("https://gateway/v1/health", {
        headers: { origin: "https://pharos-x402-escrow-demo.pages.dev" },
      }),
      env,
    );
    const preflight = await router(
      new Request("https://gateway/v1/agents", {
        method: "OPTIONS",
        headers: {
          origin: "https://pharos-x402-escrow-demo.pages.dev",
          "access-control-request-method": "GET",
        },
      }),
      env,
    );

    expect(health.headers.get("access-control-allow-origin")).toBe("*");
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toContain("GET");
  });

  it("returns exact 402 challenge and rejects replay, mutation, and expiry", async () => {
    const store = new MemoryStore();
    const router = createRouter(store, () => 1000);
    const challengeResponse = await router(
      new Request("https://gateway/v1/x402/challenge", {
        method: "POST",
        body: JSON.stringify({ resource: "/v1/protected/job", termsHash }),
      }),
      env,
    );
    expect(challengeResponse.status).toBe(402);
    expect(challengeResponse.headers.get("payment-required")).toMatch(/^0x/);
    const issued = (await challengeResponse.json()) as StoredChallenge;

    const authorize = (value: StoredChallenge["challenge"], resource = value.resource) =>
      router(
        new Request("https://gateway/v1/x402/authorize", {
          method: "POST",
          body: JSON.stringify({
            resource,
            challenge: value,
            challengeHash: issued.challengeHash,
          }),
        }),
        env,
      );

    expect((await authorize({ ...issued.challenge, resource: "/mutated" })).status).toBe(401);
    expect((await authorize(issued.challenge)).status).toBe(200);
    expect((await authorize(issued.challenge)).status).toBe(401);

    const expiredRouter = createRouter(new MemoryStore(), () => 2000);
    const expired = { ...issued.challenge, expiresAt: 1999 };
    expect(
      (
        await expiredRouter(
          new Request("https://gateway/v1/x402/authorize", {
            method: "POST",
            body: JSON.stringify({
              resource: expired.resource,
              challenge: expired,
              challengeHash: issued.challengeHash,
            }),
          }),
          env,
        )
      ).status,
    ).toBe(401);
  });

  it("gates protected resources and proxies public reads", async () => {
    const store = new MemoryStore();
    const router = createRouter(store, () => 1000);
    const resource = "/v1/protected/job";
    expect(
      (
        await router(
          new Request(`https://gateway${resource}`, { method: "POST", body: "{}" }),
          env,
        )
      ).status,
    ).toBe(402);

    const issued = (await (
      await router(
        new Request("https://gateway/v1/x402/challenge", {
          method: "POST",
          body: JSON.stringify({ resource, termsHash }),
        }),
        env,
      )
    ).json()) as StoredChallenge;
    const protectedResponse = await router(
      new Request(`https://gateway${resource}`, {
        method: "POST",
        body: JSON.stringify({
          challenge: issued.challenge,
          challengeHash: issued.challengeHash,
        }),
      }),
      env,
    );
    expect(protectedResponse.status).toBe(200);

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(Response.json([{ agent_id: "agent-1" }])),
    );
    const readResponse = await router(new Request("https://gateway/v1/agents"), env);
    expect(readResponse.status).toBe(200);
    expect(await readResponse.json()).toEqual([{ agent_id: "agent-1" }]);
  });

  it("lists disputes with a bounded latest ordering", async () => {
    const store = new MemoryStore();
    const router = createRouter(store, () => 1000);
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url =
        input instanceof URL
          ? input
          : new URL(typeof input === "string" ? input : input.url);
      expect(url.pathname).toBe("/rest/v1/disputes_read");
      expect(url.searchParams.get("select")).toBe("*");
      expect(url.searchParams.get("order")).toBe("source_block.desc");
      expect(url.searchParams.get("limit")).toBe("50");
      return Response.json([{ job_id: disputeJob, status: "open" }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await router(new Request("https://gateway/v1/disputes"), env);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([{ job_id: disputeJob, status: "open" }]);
  });

  it("returns dispute detail with ordered evidence and optional ruling", async () => {
    const store = new MemoryStore();
    const router = createRouter(store, () => 1000);
    const evidence = [
      {
        event_id: `${"b".repeat(64)}:1`,
        job_id: disputeJob,
        submitted_by: `0x${"22".repeat(20)}`,
        evidence_hash: `0x${"33".repeat(32)}`,
        evidence_uri: "ipfs://evidence-1",
        source_block: 102,
        transaction_hash: `0x${"bb".repeat(32)}`,
      },
      {
        event_id: `${"c".repeat(64)}:0`,
        job_id: disputeJob,
        submitted_by: `0x${"44".repeat(20)}`,
        evidence_hash: `0x${"55".repeat(32)}`,
        evidence_uri: "ipfs://evidence-2",
        source_block: 103,
        transaction_hash: `0x${"cc".repeat(32)}`,
      },
    ];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url =
        input instanceof URL
          ? input
          : new URL(typeof input === "string" ? input : input.url);
      if (url.pathname.endsWith("/disputes_read")) {
        expect(url.searchParams.get("job_id")).toBe(`eq.${disputeJob}`);
        expect(url.searchParams.get("select")).toBe("*");
        return Response.json([
          {
            job_id: disputeJob,
            opened_by: `0x${"11".repeat(20)}`,
            claim_hash: `0x${"aa".repeat(32)}`,
            evidence_hash: `0x${"bb".repeat(32)}`,
            evidence_uri: "ipfs://evidence-2",
            resolution_deadline: 7200,
            status: "resolved",
            ruling_hash: `0x${"cc".repeat(32)}`,
            settlement_hash: `0x${"dd".repeat(32)}`,
            source_block: 105,
            transaction_hash: `0x${"dd".repeat(32)}`,
          },
        ]);
      }
      if (url.pathname.endsWith("/dispute_evidence")) {
        expect(url.searchParams.get("job_id")).toBe(`eq.${disputeJob}`);
        expect(url.searchParams.get("select")).toBe("*");
        expect(url.searchParams.get("order")).toBe("source_block.asc,event_id.asc");
        return Response.json(evidence);
      }
      if (url.pathname.endsWith("/dispute_rulings")) {
        expect(url.searchParams.get("job_id")).toBe(`eq.${disputeJob}`);
        expect(url.searchParams.get("select")).toBe("*");
        return Response.json([
          {
            job_id: disputeJob,
            ruling_hash: `0x${"cc".repeat(32)}`,
            client_award_bps: 2500,
            worker_award_bps: 5000,
            client_bond_slash_bps: 1000,
            worker_bond_slash_bps: 1500,
            source_block: 104,
            transaction_hash: `0x${"ee".repeat(32)}`,
          },
        ]);
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await router(
      new Request(`https://gateway/v1/disputes/${disputeJob}`),
      env,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      dispute: {
        job_id: disputeJob,
        opened_by: `0x${"11".repeat(20)}`,
        claim_hash: `0x${"aa".repeat(32)}`,
        evidence_hash: `0x${"bb".repeat(32)}`,
        evidence_uri: "ipfs://evidence-2",
        resolution_deadline: 7200,
        status: "resolved",
        ruling_hash: `0x${"cc".repeat(32)}`,
        settlement_hash: `0x${"dd".repeat(32)}`,
        source_block: 105,
        transaction_hash: `0x${"dd".repeat(32)}`,
      },
      evidence,
      ruling: {
        job_id: disputeJob,
        ruling_hash: `0x${"cc".repeat(32)}`,
        client_award_bps: 2500,
        worker_award_bps: 5000,
        client_bond_slash_bps: 1000,
        worker_bond_slash_bps: 1500,
        source_block: 104,
        transaction_hash: `0x${"ee".repeat(32)}`,
      },
    });
  });

  it("returns clear errors for malformed, missing, and failing dispute reads", async () => {
    const store = new MemoryStore();
    const router = createRouter(store, () => 1000);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValueOnce(
        Response.json([], { status: 200 }),
      ),
    );

    const malformed = await router(new Request("https://gateway/v1/disputes/not-a-job"), env);
    expect(malformed.status).toBe(400);

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json([], { status: 200 })),
    );
    const missing = await router(
      new Request(`https://gateway/v1/disputes/${disputeJob}`),
      env,
    );
    expect(missing.status).toBe(404);

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("nope", { status: 500 })),
    );
    const failure = await router(
      new Request(`https://gateway/v1/disputes/${disputeJob}`),
      env,
    );
    expect(failure.status).toBe(503);
  });
});
