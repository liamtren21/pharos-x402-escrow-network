import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeAbiParameters, encodeEventTopics, parseAbiItem } from "viem";

import type { Env } from "../src/env.js";
import { scheduledIndex } from "../src/indexer.js";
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
  RELEASE2_DEPLOYMENT_BLOCK: "100",
  RELEASE3A_DEPLOYMENT_BLOCK: "101",
  AGENT_REGISTRY_ADDRESS: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  REPUTATION_REGISTRY_ADDRESS: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  JOB_MANAGER_ADDRESS: "0x1111111111111111111111111111111111111111",
  MULTISIG_DISPUTE_ADDRESS: "0x2222222222222222222222222222222222222222",
  SUPABASE_URL: "https://supabase.example",
  SUPABASE_SERVICE_ROLE_KEY: "test-only",
  INDEXER_ADMIN_TOKEN: "test-token",
  WALRUS_AGGREGATOR_URL: "https://aggregator.example",
  WALRUS_PUBLISHER_URL: "https://publisher.example",
  INDEXER_MAX_BLOCKS: "100",
} satisfies Env;
const termsHash = `0x${"11".repeat(32)}` as const;
const disputeJob = `0x${"aa".repeat(32)}` as const;
const disputeOpenedAbi = parseAbiItem(
  "event DisputeOpened(bytes32 indexed jobId,address indexed openedBy,bytes32 indexed claimHash,bytes32 evidenceHash,string evidenceURI,uint64 resolutionDeadline)",
);
const rulingSubmittedAbi = parseAbiItem(
  "event RulingSubmitted(bytes32 indexed jobId,bytes32 indexed rulingHash,uint16 clientAwardBps,uint16 workerAwardBps,uint16 clientBondSlashBps,uint16 workerBondSlashBps)",
);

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

  it("scheduled indexing scans release 3A addresses and projects dispute events", async () => {
    const openedArgs = {
      jobId: disputeJob,
      openedBy: `0x${"33".repeat(20)}`,
      claimHash: `0x${"44".repeat(32)}`,
      evidenceHash: `0x${"55".repeat(32)}`,
      evidenceURI: "ipfs://opened",
      resolutionDeadline: 7200n,
    } as const;
    const rulingArgs = {
      jobId: disputeJob,
      rulingHash: `0x${"66".repeat(32)}`,
      clientAwardBps: 6000,
      workerAwardBps: 4000,
      clientBondSlashBps: 1000,
      workerBondSlashBps: 2000,
    } as const;
    const openedTopics = encodeEventTopics({
      abi: [disputeOpenedAbi],
      eventName: "DisputeOpened",
      args: openedArgs,
    }) as [`0x${string}`, ...`0x${string}`[]];
    const rulingTopics = encodeEventTopics({
      abi: [rulingSubmittedAbi],
      eventName: "RulingSubmitted",
      args: rulingArgs,
    }) as [`0x${string}`, ...`0x${string}`[]];
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const requestUrl = input instanceof URL ? input : new URL(String(input));
      if (requestUrl.origin === env.SUPABASE_URL) {
        if (requestUrl.pathname.endsWith("/indexer_checkpoints")) {
          if (requestUrl.searchParams.get("indexer_name") === "eq.release2") {
            return Response.json([
              {
                indexer_name: "release2",
                deployment_block: 100,
                next_block: 289,
                last_block_hash: null,
              },
            ]);
          }
          return Response.json([
            {
              indexer_name: "release3a",
              deployment_block: 101,
              next_block: 101,
              last_block_hash: null,
            },
          ]);
        }
        if (requestUrl.pathname.endsWith("/disputes")) {
          return new Response("ok", { status: 201 });
        }
        if (requestUrl.pathname.endsWith("/dispute_rulings")) {
          return new Response("ok", { status: 201 });
        }
        if (requestUrl.pathname.endsWith("/indexed_blocks")) {
          return new Response("ok", { status: 201 });
        }
        throw new Error(`Unexpected supabase request: ${requestUrl.pathname}`);
      }

      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (body.method === "eth_blockNumber") {
        return Response.json({ jsonrpc: "2.0", id: 1, result: "0x120" });
      }
      if (body.method === "eth_getLogs") {
        expect(body.params[0].address).toEqual([
          env.JOB_MANAGER_ADDRESS,
          env.MULTISIG_DISPUTE_ADDRESS,
        ]);
        expect(body.params[0].fromBlock).toBe("0x65");
        expect(body.params[0].toBlock).toBe("0xc8");
        return Response.json({
          jsonrpc: "2.0",
          id: 1,
          result: [
            {
              address: env.MULTISIG_DISPUTE_ADDRESS,
              blockNumber: "0x66",
              transactionHash: `0x${"bb".repeat(32)}`,
              transactionIndex: "0x2",
              logIndex: "0x0",
              data: encodeAbiParameters(
                [
                  { type: "uint16" },
                  { type: "uint16" },
                  { type: "uint16" },
                  { type: "uint16" },
                ],
                [
                  rulingArgs.clientAwardBps,
                  rulingArgs.workerAwardBps,
                  rulingArgs.clientBondSlashBps,
                  rulingArgs.workerBondSlashBps,
                ],
              ),
              topics: rulingTopics,
            },
            {
              address: env.JOB_MANAGER_ADDRESS,
              blockNumber: "0x66",
              transactionHash: `0x${"aa".repeat(32)}`,
              transactionIndex: "0x1",
              logIndex: "0x0",
              data: encodeAbiParameters(
                [
                  { type: "bytes32" },
                  { type: "string" },
                  { type: "uint64" },
                ],
                [openedArgs.evidenceHash, openedArgs.evidenceURI, openedArgs.resolutionDeadline],
              ),
              topics: openedTopics,
            },
          ],
        });
      }
      if (body.method === "eth_getBlockByNumber") {
        expect(body.params[0]).toBe("0xc8");
        return Response.json({
          jsonrpc: "2.0",
          id: 1,
          result: {
            hash: "0xblock120",
            parentHash: "0xblock11f",
          },
        });
      }
      throw new Error(`Unexpected rpc method: ${body.method}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await scheduledIndex(env);

    const callPaths = fetchMock.mock.calls.map(([input]) => String(input));
    const disputeIndex = callPaths.findIndex((value) =>
      value.includes("/rest/v1/disputes?on_conflict=job_id"),
    );
    const rulingIndex = callPaths.findIndex((value) =>
      value.includes("/rest/v1/dispute_rulings?on_conflict=job_id"),
    );
    expect(disputeIndex).toBeGreaterThan(-1);
    expect(rulingIndex).toBeGreaterThan(-1);
    expect(disputeIndex).toBeLessThan(rulingIndex);
    expect(
      callPaths.filter((value) => value.includes("/rest/v1/indexer_checkpoints?on_conflict=indexer_name")),
    ).toHaveLength(1);
    expect(
      callPaths.filter((value) => value.includes("/rest/v1/indexed_blocks?on_conflict=block_number")),
    ).toHaveLength(1);
  });
});
