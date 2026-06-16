import { describe, expect, it, vi } from "vitest";

import { loadDemoSnapshot } from "../src/demo/api.js";

describe("Release 3A public demo API", () => {
  it("normalizes health, active agents, reputation totals, and disputes", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ok: true, chainId: 688689, release: 2 }))
      .mockResolvedValueOnce(
        Response.json([
          { agent_id: "agent-1", active: true, operator_address: "0x1", version: 3 },
          { agent_id: "agent-2", active: false, operator_address: "0x2", version: 1 },
        ]),
      )
      .mockResolvedValueOnce(
        Response.json([
          {
            agent_address: "0x1",
            completed_jobs: 4,
            verified_jobs: 3,
            total_value_settled: "125000000000000000000",
          },
        ]),
      )
      .mockResolvedValueOnce(
        Response.json([
          {
            job_id: `0x${"11".repeat(32)}`,
            claim_hash: `0x${"22".repeat(32)}`,
            evidence_hash: `0x${"33".repeat(32)}`,
            evidence_uri: "walrus://worker-win",
            status: "resolved",
            ruling_hash: `0x${"44".repeat(32)}`,
            settlement_hash: `0x${"55".repeat(32)}`,
            source_block: 101,
          },
        ]),
      );

    const snapshot = await loadDemoSnapshot("https://gateway.example", request);

    expect(snapshot.dependencies.worker).toBe("online");
    expect(snapshot.activeAgents).toBe(1);
    expect(snapshot.completedJobs).toBe(4);
    expect(snapshot.verifiedJobs).toBe(3);
    expect(snapshot.settledValue).toBe(125n * 10n ** 18n);
    expect(snapshot.disputes).toHaveLength(1);
    expect(snapshot.disputes[0]?.evidence_uri).toBe("walrus://worker-win");
  });

  it("preserves live Release 2 metrics when only dispute reads fail", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ok: true, chainId: 688689, release: 3 }))
      .mockResolvedValueOnce(
        Response.json([
          { agent_id: "agent-1", active: true, operator_address: "0x1", version: 3 },
        ]),
      )
      .mockResolvedValueOnce(
        Response.json([
          {
            agent_address: "0x1",
            completed_jobs: 4,
            verified_jobs: 3,
            total_value_settled: "125000000000000000000",
          },
        ]),
      )
      .mockRejectedValueOnce(new Error("dispute projection unavailable"));

    const snapshot = await loadDemoSnapshot("https://gateway.example", request);

    expect(snapshot.dependencies.worker).toBe("online");
    expect(snapshot.dependencies.indexer).toBe("degraded");
    expect(snapshot.activeAgents).toBe(1);
    expect(snapshot.completedJobs).toBe(4);
    expect(snapshot.settledValue).toBe(125n * 10n ** 18n);
    expect(snapshot.disputes).toEqual([]);
  });
});
