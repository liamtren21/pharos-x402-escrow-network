import { describe, expect, it } from "vitest";
import { parseUnits } from "viem";

import {
  buildRelease3AAcceptanceScenarios,
  calculateRelease3AAcceptanceAllocation,
  parseRelease3AAcceptanceCli,
  stringifyRelease3AAcceptanceReport,
  summarizeRelease3AAcceptanceScenarioStatus,
  type Release3AAcceptanceDeploymentManifest,
} from "../src/release3a-acceptance.js";

const address = (digit: string) => `0x${digit.repeat(40)}` as const;
const hash = (digit: string) => `0x${digit.repeat(64)}` as const;

const manifest: Release3AAcceptanceDeploymentManifest = {
  chain: {
    network: "pharos_atlantic",
    id: 688689,
    name: "Pharos Atlantic",
    rpcUrl: "https://atlantic.dplabs-internal.com",
    explorerUrl: "https://atlantic.pharosscan.xyz",
  },
  deploymentId: "atlantic-release-3a",
  deploymentBlock: 123456,
  deployer: address("1"),
  serviceWallet: address("2"),
  constructor: {
    treasury: address("3"),
    arbitrator: address("4"),
    selectedWorker: address("5"),
    expectedArtifactHash: hash("d"),
    clientBondBps: 500,
    workerBondBps: 250,
  },
  core: {
    manager: address("6"),
    registry: address("7"),
    vault: address("8"),
    receipts: address("9"),
  },
  modules: {
    assignment: address("a"),
    payment: address("b"),
    verifier: address("c"),
    dispute: address("d"),
    bond: address("e"),
    fee: address("f"),
  },
  tokens: {
    mock: address("1"),
  },
};

describe("Release 3A Atlantic acceptance helpers", () => {
  it("parses the acceptance mode flags", () => {
    expect(parseRelease3AAcceptanceCli([])).toMatchObject({ mode: "prepare" });
    expect(parseRelease3AAcceptanceCli(["--prepare"])).toMatchObject({ mode: "prepare" });
    expect(parseRelease3AAcceptanceCli(["--verify"])).toMatchObject({ mode: "verify" });
    expect(() => parseRelease3AAcceptanceCli(["--prepare", "--verify"])).toThrow();
  });

  it("builds four distinct scenarios with the expected ruling shapes", () => {
    const scenarios = buildRelease3AAcceptanceScenarios(manifest, 1_700_000_000n);

    expect(scenarios).toHaveLength(4);
    expect(scenarios.map((scenario) => scenario.id)).toEqual([
      "worker-100",
      "client-100",
      "split-6000-4000",
      "timeout",
    ]);
    expect(new Set(scenarios.map((scenario) => scenario.claimHash)).size).toBe(4);
    expect(new Set(scenarios.map((scenario) => scenario.evidenceHash)).size).toBe(4);
    expect(new Set(scenarios.map((scenario) => scenario.resultHash)).size).toBe(1);
    expect(new Set(scenarios.map((scenario) => scenario.rulingHash).filter(Boolean)).size).toBe(
      3,
    );

    expect(scenarios[0].ruling).toMatchObject({
      clientAwardBps: 0,
      workerAwardBps: 10_000,
      clientBondSlashBps: 0,
      workerBondSlashBps: 0,
    });
    expect(scenarios[2].ruling).toMatchObject({
      clientAwardBps: 6_000,
      workerAwardBps: 4_000,
      clientBondSlashBps: 1_000,
      workerBondSlashBps: 2_000,
    });
    expect(scenarios[3].timeoutEligibleAt).toBe(1_700_003_601n);
  });

  it("calculates exact settlement allocations for ruling scenarios", () => {
    const paymentAmount = parseUnits("1000", 18);
    const clientBond = parseUnits("50", 18);
    const workerBond = parseUnits("25", 18);

    expect(
      calculateRelease3AAcceptanceAllocation({
        paymentAmount,
        clientBond,
        workerBond,
        ruling: {
          clientAwardBps: 0,
          workerAwardBps: 10_000,
          clientBondSlashBps: 0,
          workerBondSlashBps: 0,
          rulingHash: hash("1"),
        },
      }),
    ).toEqual({
      clientDelta: parseUnits("50", 18),
      workerDelta: parseUnits("1015", 18),
      treasuryDelta: parseUnits("10", 18),
      treasuryFee: parseUnits("10", 18),
    });

    expect(
      calculateRelease3AAcceptanceAllocation({
        paymentAmount,
        clientBond,
        workerBond,
        ruling: {
          clientAwardBps: 6_000,
          workerAwardBps: 4_000,
          clientBondSlashBps: 1_000,
          workerBondSlashBps: 2_000,
          rulingHash: hash("2"),
        },
      }),
    ).toEqual({
      clientDelta: parseUnits("650", 18),
      workerDelta: parseUnits("421", 18),
      treasuryDelta: parseUnits("4", 18),
      treasuryFee: parseUnits("4", 18),
    });
  });

  it("rejects secret-like properties when serializing the public report", () => {
    expect(() =>
      stringifyRelease3AAcceptanceReport({
        mode: "prepare",
        scenarios: [],
        metadata: {
          privateKey: "never publish",
        },
      }),
    ).toThrow(/secret-like/i);
  });

  it("distinguishes pending and passed acceptance scenarios", () => {
    expect(
      summarizeRelease3AAcceptanceScenarioStatus({
        mode: "verify",
        kind: "settle",
        requiredTransactionHashes: {
          createJob: hash("1"),
          assignDirect: hash("2"),
          fundJob: hash("3"),
          acceptAssignment: hash("4"),
          startWork: hash("5"),
          submitResult: hash("6"),
          verifyResult: hash("7"),
          openDispute: hash("8"),
        },
        expectedReceiptHash: hash("9"),
      }),
    ).toBe("pending");

    expect(
      summarizeRelease3AAcceptanceScenarioStatus({
        mode: "verify",
        kind: "settle",
        requiredTransactionHashes: {
          createJob: hash("1"),
          assignDirect: hash("2"),
          fundJob: hash("3"),
          acceptAssignment: hash("4"),
          startWork: hash("5"),
          submitResult: hash("6"),
          verifyResult: hash("7"),
          openDispute: hash("8"),
          submitRuling: hash("a"),
        },
        expectedReceiptHash: hash("9"),
        actualRulingHash: hash("a"),
        actualReceiptHash: hash("9"),
      }),
    ).toBe("passed");

    expect(
      summarizeRelease3AAcceptanceScenarioStatus({
        mode: "verify",
        kind: "timeout",
        requiredTransactionHashes: {
          createJob: hash("1"),
          assignDirect: hash("2"),
          fundJob: hash("3"),
          acceptAssignment: hash("4"),
          startWork: hash("5"),
          submitResult: hash("6"),
          verifyResult: hash("7"),
          openDispute: hash("8"),
        },
        timeoutEligible: true,
      }),
    ).toBe("pending");
  });
});
