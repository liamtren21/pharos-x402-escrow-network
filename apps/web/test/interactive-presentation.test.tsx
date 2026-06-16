// @vitest-environment jsdom

import type { SettlementReceipt } from "@pharos-escrow/protocol";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { LifecycleTimeline } from "../src/components/LifecycleTimeline.js";
import { ReceiptPanel } from "../src/components/ReceiptPanel.js";

const mismatchReceipt: SettlementReceipt = {
  jobId: `0x${"11".repeat(32)}`,
  terminalState: 8,
  paymentAmount: 100n,
  treasuryFee: 1n,
  clientBond: 5n,
  workerBond: 2n,
  resultHash: `0x${"22".repeat(32)}`,
  evidenceHash: `0x${"33".repeat(32)}`,
  timestamp: 123,
  disputeClaimHash: `0x${"44".repeat(32)}`,
  disputeEvidenceHash: `0x${"55".repeat(32)}`,
  rulingHash: `0x${"66".repeat(32)}`,
  settlementHash: `0x${"77".repeat(32)}`,
};

afterEach(() => {
  cleanup();
});

describe("interactive presentation states", () => {
  it("presents absent, known, and unknown job states safely", async () => {
    const dashboard = await import("../src/components/InteractiveDashboard.js");
    const getJobStatePresentation = (
      dashboard as Record<string, unknown>
    ).getJobStatePresentation as
      | ((state: number, hasJob: boolean) => { label: string; slug: string })
      | undefined;

    expect(getJobStatePresentation).toBeTypeOf("function");
    expect(getJobStatePresentation?.(0, false)).toEqual({
      label: "Not created",
      slug: "idle",
    });
    expect(getJobStatePresentation?.(0, true)).toEqual({
      label: "Draft",
      slug: "draft",
    });
    expect(getJobStatePresentation?.(4, true)).toEqual({
      label: "In Progress",
      slug: "in-progress",
    });
    expect(getJobStatePresentation?.(999, true)).toEqual({
      label: "Unknown state",
      slug: "unknown",
    });
  });

  it("marks lifecycle steps and empty receipts with explicit state attributes", () => {
    const { container: timelineContainer } = render(
      <LifecycleTimeline
        progress={2}
        hashes={{}}
        onService={() => {}}
        onSettle={() => {}}
      />,
    );

    const steps = Array.from(timelineContainer.querySelectorAll("[data-step-state]"));
    expect(steps).toHaveLength(8);
    expect(
      steps.filter((step) => step.getAttribute("data-step-state") === "complete"),
    ).toHaveLength(2);
    expect(
      steps.filter((step) => step.getAttribute("data-step-state") === "active"),
    ).toHaveLength(1);
    expect(
      steps.filter((step) => step.getAttribute("data-step-state") === "pending"),
    ).toHaveLength(5);
    expect(timelineContainer.querySelector("[aria-current='step']")).toBe(steps[2]);

    const { container: receiptContainer } = render(<ReceiptPanel />);
    expect(receiptContainer.querySelector("[data-receipt-state='empty']")).toBeTruthy();
  });

  it("describes a receipt mismatch without claiming the commitments match", () => {
    const { container } = render(
      <ReceiptPanel
        data={{
          receipt: mismatchReceipt,
          localHash: `0x${"88".repeat(32)}`,
          onchainHash: `0x${"99".repeat(32)}`,
          verified: false,
        }}
      />,
    );

    expect(container.querySelector("[data-receipt-state='mismatch']")).toBeTruthy();
    expect(screen.getByText("Receipt hash mismatch")).toBeTruthy();
    expect(
      screen.getByText(
        "Local and on-chain commitments differ and should be investigated.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/matches the Atlantic record/i)).toBeNull();
  });
});
