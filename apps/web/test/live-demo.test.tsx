// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LiveDemo } from "../src/components/LiveDemo.js";

const disputeRows = [
  {
    job_id: `0x${"11".repeat(32)}`,
    claim_hash: `0x${"21".repeat(32)}`,
    evidence_hash: `0x${"31".repeat(32)}`,
    evidence_uri: "walrus://worker-100",
    status: "resolved",
    ruling_hash: `0x${"41".repeat(32)}`,
    settlement_hash: `0x${"51".repeat(32)}`,
    source_block: 101,
  },
  {
    job_id: `0x${"12".repeat(32)}`,
    claim_hash: `0x${"22".repeat(32)}`,
    evidence_hash: `0x${"32".repeat(32)}`,
    evidence_uri: "walrus://client-100",
    status: "resolved",
    ruling_hash: `0x${"42".repeat(32)}`,
    settlement_hash: `0x${"52".repeat(32)}`,
    source_block: 102,
  },
  {
    job_id: `0x${"13".repeat(32)}`,
    claim_hash: `0x${"23".repeat(32)}`,
    evidence_hash: `0x${"33".repeat(32)}`,
    evidence_uri: "walrus://split-6000-4000",
    status: "resolved",
    ruling_hash: `0x${"43".repeat(32)}`,
    settlement_hash: `0x${"53".repeat(32)}`,
    source_block: 103,
  },
  {
    job_id: `0x${"14".repeat(32)}`,
    claim_hash: `0x${"24".repeat(32)}`,
    evidence_hash: `0x${"34".repeat(32)}`,
    evidence_uri: "walrus://timeout",
    status: "timed_out",
    ruling_hash: null,
    settlement_hash: `0x${"54".repeat(32)}`,
    source_block: 104,
  },
] as const;

const snapshot = {
  dependencies: {
    atlantic: "online",
    worker: "online",
    indexer: "online",
    walrus: "online",
  },
  activeAgents: 1,
  completedJobs: 4,
  verifiedJobs: 3,
  settledValue: 125n * 10n ** 18n,
  agents: [],
  reputation: [],
  disputes: disputeRows,
  refreshedAt: 1,
} as const;

describe("LiveDemo", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("starts at identity and advances through the protocol", async () => {
    render(<LiveDemo loadSnapshot={vi.fn().mockResolvedValue(snapshot)} />);
    const liveDemo = document.querySelector(".live-demo");
    expect(liveDemo?.getAttribute("data-scenario")).toBe("happy");
    expect(liveDemo?.getAttribute("data-stage")).toBe("identity");
    expect(document.querySelector(".flow-stage[aria-current='step']")?.textContent).toContain(
      "Agent identity",
    );
    expect(screen.getByRole("heading", { name: "Agent identity" })).toBeTruthy();

    await act(async () => vi.advanceTimersByTimeAsync(7_500));

    expect(screen.getByRole("heading", { name: "x402 negotiation" })).toBeTruthy();
  });

  it("updates current-loop metrics as the walkthrough reaches settlement", async () => {
    render(<LiveDemo loadSnapshot={vi.fn().mockResolvedValue(snapshot)} />);
    await act(async () => vi.runAllTicks());

    const metrics = screen.getByRole("region", {
      name: "Current demo loop metrics",
    });
    expect(within(metrics).getByText("0 MOCK")).toBeTruthy();
    expect(within(metrics).getByText("Live baseline: 125 MOCK")).toBeTruthy();

    for (let index = 0; index < 4; index++) {
      await act(async () => vi.advanceTimersByTimeAsync(7_500));
    }

    expect(screen.getByRole("heading", { name: "Verify and settle" })).toBeTruthy();
    expect(within(metrics).getByText("1", { selector: "[data-metric='completed'] strong" })).toBeTruthy();
    expect(within(metrics).getByText("1", { selector: "[data-metric='verified'] strong" })).toBeTruthy();
    expect(within(metrics).getByText("100 MOCK")).toBeTruthy();
  });

  it("pauses, resumes, and applies fast speed", async () => {
    render(<LiveDemo loadSnapshot={vi.fn().mockResolvedValue(snapshot)} />);
    fireEvent.click(screen.getByRole("button", { name: "Pause demo" }));
    await act(async () => vi.advanceTimersByTimeAsync(12_000));
    expect(screen.getByRole("heading", { name: "Agent identity" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Demo speed"), {
      target: { value: "fast" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Resume demo" }));
    await act(async () => vi.advanceTimersByTimeAsync(4_000));

    expect(screen.getByRole("heading", { name: "x402 negotiation" })).toBeTruthy();
  });

  it("refreshes live data when a new loop starts", async () => {
    const loadSnapshot = vi.fn().mockResolvedValue(snapshot);
    render(<LiveDemo loadSnapshot={loadSnapshot} />);
    for (let index = 0; index < 6; index++) {
      await act(async () => vi.advanceTimersByTimeAsync(7_500));
    }

    expect(loadSnapshot).toHaveBeenCalledTimes(2);
  });

  it("selects a rejection scenario and resets the walkthrough", async () => {
    render(<LiveDemo loadSnapshot={vi.fn().mockResolvedValue(snapshot)} />);
    await act(async () => vi.advanceTimersByTimeAsync(7_500));
    expect(screen.getByRole("heading", { name: "x402 negotiation" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Demo scenario"), {
      target: { value: "security" },
    });

    expect(screen.getByRole("heading", { name: "Agent identity" })).toBeTruthy();
    expect(screen.getByText("Security / Rejection", { selector: ".scenario-name" })).toBeTruthy();
    expect(screen.getByText("Scenario simulation")).toBeTruthy();
    expect(screen.getByText(/rejected before negotiation/i)).toBeTruthy();
  });

  it("shows a degraded dependency overlay for recovery scenarios", () => {
    render(<LiveDemo loadSnapshot={vi.fn().mockResolvedValue(snapshot)} />);
    fireEvent.change(screen.getByLabelText("Demo scenario"), {
      target: { value: "recovery" },
    });

    expect(screen.getAllByText("degraded")).toHaveLength(4);
    expect(screen.getByText("Recovery / Degraded", { selector: ".scenario-name" })).toBeTruthy();
  });

  it("rotates scenarios after each complete loop in auto mode", async () => {
    render(<LiveDemo loadSnapshot={vi.fn().mockResolvedValue(snapshot)} />);
    fireEvent.change(screen.getByLabelText("Demo scenario"), {
      target: { value: "auto" },
    });

    expect(screen.getByText("Happy Path", { selector: ".scenario-name" })).toBeTruthy();
    for (let index = 0; index < 6; index++) {
      await act(async () => vi.advanceTimersByTimeAsync(7_500));
    }

    expect(screen.getByText("Dispute / Worker Win", { selector: ".scenario-name" })).toBeTruthy();
    expect(screen.getByText("Scenario simulation")).toBeTruthy();
  });

  it.each([
    ["dispute-worker-win", "walrus://worker-100", "Client 50 / Worker 1015 / Treasury 10"],
    ["dispute-client-win", "walrus://client-100", "Client 1050 / Worker 25 / Treasury 0"],
    ["dispute-split", "walrus://split-6000-4000", "Client 650 / Worker 421 / Treasury 4"],
    ["dispute-timeout", "walrus://timeout", "Client 1050 / Worker 25 / Treasury 0"],
  ])("shows indexed evidence and allocation for %s", async (scenario, evidenceUri, allocation) => {
    render(<LiveDemo loadSnapshot={vi.fn().mockResolvedValue(snapshot)} />);
    await act(async () => vi.runAllTicks());
    fireEvent.change(screen.getByLabelText("Demo scenario"), {
      target: { value: scenario },
    });

    for (let index = 0; index < 4; index++) {
      await act(async () => vi.advanceTimersByTimeAsync(7_500));
    }

    expect(screen.getByText(new RegExp(evidenceUri))).toBeTruthy();
    expect(
      screen.getByRole("link", { name: new RegExp(evidenceUri) }).getAttribute("href"),
    ).toContain("/v1/disputes/");
    expect(screen.getByText(new RegExp(allocation))).toBeTruthy();
    expect(screen.getByText(/0x[0-9a-f]{64}/i)).toBeTruthy();
    if (scenario === "dispute-timeout") {
      expect(screen.getByText(/timed out/i)).toBeTruthy();
      expect(screen.getByText("1", { selector: "[data-metric='refunded'] strong" })).toBeTruthy();
    } else {
      expect(screen.getByText(/Ruling 0x/i, { selector: "code" })).toBeTruthy();
      expect(screen.getByText("1", { selector: "[data-metric='disputed'] strong" })).toBeTruthy();
    }
  });

  it("selects the latest canonical scenario instead of an older retry", async () => {
    const olderRetry = {
      ...disputeRows[0],
      job_id: `0x${"99".repeat(32)}`,
      status: "timed_out" as const,
      ruling_hash: null,
      source_block: 90,
    };
    render(
      <LiveDemo
        loadSnapshot={vi.fn().mockResolvedValue({
          ...snapshot,
          disputes: [olderRetry, ...disputeRows],
        })}
      />,
    );
    await act(async () => vi.runAllTicks());
    fireEvent.change(screen.getByLabelText("Demo scenario"), {
      target: { value: "dispute-worker-win" },
    });

    expect(screen.getByText(new RegExp(disputeRows[0].job_id))).toBeTruthy();
    expect(screen.queryByText(new RegExp(olderRetry.job_id))).toBeNull();
  });
});
