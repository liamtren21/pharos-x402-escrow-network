import { describe, expect, it } from "vitest";
import { encodeEventTopics, parseUnits } from "viem";

import {
  buildRelease3AAcceptanceScenarios,
  calculateRelease3AAcceptanceAllocation,
  parseRelease3AAcceptanceCli,
  prepareRelease3AAcceptanceWithRuntime,
  verifyRelease3AAcceptanceWithRuntime,
  stringifyRelease3AAcceptanceReport,
  summarizeRelease3AAcceptanceScenarioStatus,
  type Release3AAcceptanceDeploymentManifest,
  type Release3AAcceptanceReport,
} from "../src/release3a-acceptance.js";
import { hashSettlementReceipt } from "@pharos-escrow/protocol";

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

function makePreparedReport(overrides: Partial<Release3AAcceptanceReport> = {}): Release3AAcceptanceReport {
  const preparedAtBlockTimestamp = 1_700_000_000n;
  const scenarios = buildRelease3AAcceptanceScenarios(manifest, preparedAtBlockTimestamp);
  return {
    mode: "prepare",
    manifestPath: "deployments/atlantic-release3a.json",
    outputPath: "deployments/atlantic-release3a-acceptance.json",
    chain: manifest.chain,
    arbitratorMode: "contract",
    wallets: {
      client: address("2"),
      worker: address("5"),
      treasury: manifest.constructor.treasury,
      arbitrator: manifest.constructor.arbitrator,
    },
    balances: {
      starting: {
        client: "5000000000000000000000",
        worker: "5000000000000000000000",
        treasury: "0",
        vault: "0",
      },
      expectedFinal: {
        client: "0",
        worker: "0",
        treasury: "0",
        vault: "0",
      },
    },
    token: manifest.tokens.mock,
    preparedAtBlockTimestamp,
    approvals: {
      client: hash("c"),
      worker: hash("d"),
    },
    scenarios: scenarios.map((scenario, index) => ({
      ...scenario,
      jobId: hash(String(index + 1)),
      resolutionDeadline: 1_700_003_600n,
      transactions: {
        createJob: hash("1"),
        assignDirect: hash("2"),
        fundJob: hash("3"),
        acceptAssignment: hash("4"),
        startWork: hash("5"),
        submitResult: hash("6"),
        verifyResult: hash("7"),
        openDispute: hash("8"),
      },
      status: "passed",
      receipt: {
        receiptHash: hash("a"),
        settlementHash: hash("b"),
        terminalState: 8,
        clientBond: "50000000000000000000",
        workerBond: "25000000000000000000",
        paymentAmount: "1000000000000000000000",
        treasuryFee: "10000000000000000000",
        resultHash: scenario.resultHash,
        evidenceHash: hash("e"),
        disputeClaimHash: scenario.claimHash,
        disputeEvidenceHash: scenario.evidenceHash,
        rulingHash: scenario.rulingHash ?? "0x0000000000000000000000000000000000000000000000000000000000000000",
        timestamp: "1700003600",
      },
      expectedSettlementHash: hash("b"),
    })),
    ...overrides,
  };
}

function createFakeRuntime(options: {
  clientAllowance?: bigint;
  workerAllowance?: bigint;
  clientBalance?: bigint;
  workerBalance?: bigint;
  treasuryBalance?: bigint;
  currentTimestamp?: bigint;
  receiptMode?: "settled" | "pending" | "timeout";
  allowResolveDispute?: boolean;
  allowTimeoutDispute?: boolean;
} = {}) {
  const calls: Array<{ type: string; functionName?: string; args?: unknown[] }> = [];
  const approvals = new Map<string, bigint>();
  approvals.set(
    `${address("2").toLowerCase()}:${manifest.core.vault.toLowerCase()}`,
    options.clientAllowance ?? 0n,
  );
  approvals.set(
    `${address("5").toLowerCase()}:${manifest.core.vault.toLowerCase()}`,
    options.workerAllowance ?? 0n,
  );

  const balances = new Map<string, bigint>([
    [
      `${address("2").toLowerCase()}:${manifest.tokens.mock.toLowerCase()}`,
      options.clientBalance ?? 4_500n * 10n ** 18n,
    ],
    [
      `${address("5").toLowerCase()}:${manifest.tokens.mock.toLowerCase()}`,
      options.workerBalance ?? 400n * 10n ** 18n,
    ],
    [
      `${manifest.constructor.treasury.toLowerCase()}:${manifest.tokens.mock.toLowerCase()}`,
      options.treasuryBalance ?? 0n,
    ],
    [`${manifest.core.vault.toLowerCase()}:${manifest.tokens.mock.toLowerCase()}`, 0n],
  ]);
  const jobIds = [hash("1"), hash("2"), hash("3"), hash("4")] as const;
  const scenarioTemplates = buildRelease3AAcceptanceScenarios(manifest, 1_700_000_000n);
  const scenarioByJobId = new Map(
    jobIds.map((jobId, index) => [jobId.toLowerCase(), scenarioTemplates[index]] as const),
  );
  let createdJobCount = 0;
  const txReceipts = new Map<
    string,
    {
      logs: Array<{
        address: string;
        topics: readonly string[];
        data: string;
      }>;
    }
  >();

  const clientWallet = {
    account: { address: address("2") },
    chain: undefined,
    async signTypedData() {
      return hash("f");
    },
    async writeContract(params: { functionName: string; args: readonly unknown[] }) {
      calls.push({ type: "write", functionName: params.functionName, args: [...params.args] });
      if (params.functionName === "approve") {
        const [spender, amount] = params.args as [string, bigint];
        approvals.set(`${address("2").toLowerCase()}:${spender.toLowerCase()}`, amount);
        return hash("c");
      }
      if (params.functionName === "resolveDispute" || params.functionName === "timeoutDispute") {
        const txHash = hash(`9${calls.length}`);
        txReceipts.set(txHash, { logs: [] });
        return txHash;
      }
      const txHash = hash(`1${calls.length}`);
      if (params.functionName === "createJob") {
        const createJobLog = {
          address: manifest.core.registry,
          topics: encodeEventTopics({
            abi: [
              {
                type: "event",
                name: "JobCreated",
                inputs: [
                  { name: "jobId", type: "bytes32", indexed: true },
                  { name: "client", type: "address", indexed: true },
                  { name: "termsHash", type: "bytes32", indexed: true },
                ],
              },
            ] as const,
            eventName: "JobCreated",
            args: {
              jobId: jobIds[Math.min(createdJobCount, jobIds.length - 1)],
              client: address("2"),
              termsHash: hash("e"),
            },
          }),
          data: "0x",
        };
        txReceipts.set(txHash, { logs: [createJobLog] });
        createdJobCount += 1;
      } else {
        txReceipts.set(txHash, { logs: [] });
      }
      return txHash;
    },
  };

  const workerWallet = {
    account: { address: address("5") },
    chain: undefined,
    async writeContract(params: { functionName: string; args: readonly unknown[] }) {
      calls.push({ type: "write", functionName: params.functionName, args: [...params.args] });
      if (params.functionName === "approve") {
        const [spender, amount] = params.args as [string, bigint];
        approvals.set(`${address("5").toLowerCase()}:${spender.toLowerCase()}`, amount);
        return hash("d");
      }
      const txHash = hash(`2${calls.length}`);
      txReceipts.set(txHash, { logs: [] });
      return txHash;
    },
  };

  const publicClient = {
    async getChainId() {
      return 688689;
    },
    async getBlock() {
      return { timestamp: options.currentTimestamp ?? 1_700_000_000n };
    },
    async getCode() {
      return "0x1234";
    },
    async waitForTransactionReceipt({ hash }: { hash: string }) {
      calls.push({ type: "wait", args: [hash] });
      return txReceipts.get(hash) ?? { logs: [] };
    },
    async readContract(params: { functionName: string; args: readonly unknown[] }) {
      calls.push({ type: "read", functionName: params.functionName, args: [...params.args] });
      if (params.functionName === "balanceOf") {
        return balances.get(`${(params.args[0] as string).toLowerCase()}:${manifest.tokens.mock.toLowerCase()}`) ?? 0n;
      }
      if (params.functionName === "allowance") {
        return approvals.get(`${(params.args[0] as string).toLowerCase()}:${(params.args[1] as string).toLowerCase()}`) ?? 0n;
      }
      if (params.functionName === "createJobNonce") return 0n;
      if (params.functionName === "getDispute") return { resolutionDeadline: 1_700_003_600n };
      if (params.functionName === "getReceipt") {
        const jobId = params.args[0] as string;
        if (options.receiptMode === "pending") {
          return undefined;
        }
        const scenario = scenarioByJobId.get(jobId.toLowerCase());
        const isTimeoutJob = scenario?.kind === "timeout";
        if (!scenario) {
          return undefined;
        }
        return {
          jobId,
          terminalState: 8,
          paymentAmount: scenario.terms.paymentAmount,
          treasuryFee: scenario.expectedAllocation.treasuryFee,
          clientBond: scenario.terms.clientBond,
          workerBond: scenario.terms.workerBond,
          resultHash: scenario.resultHash,
          evidenceHash: scenario.proofHash,
          timestamp: 1_700_000_000n,
          disputeClaimHash: scenario.claimHash,
          disputeEvidenceHash: scenario.evidenceHash,
          rulingHash: isTimeoutJob
            ? "0x0000000000000000000000000000000000000000000000000000000000000000"
            : (scenario?.rulingHash ?? hash("f")),
          settlementHash: hash("b"),
        };
      }
      if (params.functionName === "getJob") {
        return { state: 6, terms: { challengeDeadlineSeconds: 3_600n } };
      }
      if (params.functionName === "getRuling") {
        const jobId = params.args[0] as string;
        const scenario = scenarioByJobId.get(jobId.toLowerCase());
        if (scenario?.kind === "timeout") {
          return [undefined, false];
        }
        if (!scenario || !scenario.ruling) {
          return [undefined, false];
        }
        return [
          {
            clientAwardBps: scenario.ruling.clientAwardBps,
            workerAwardBps: scenario.ruling.workerAwardBps,
            clientBondSlashBps: scenario.ruling.clientBondSlashBps,
            workerBondSlashBps: scenario.ruling.workerBondSlashBps,
            rulingHash: scenario.ruling.rulingHash,
          },
          true,
        ];
      }
      if (params.functionName === "balanceOfJob") {
        return { token: "0x0000000000000000000000000000000000000000" };
      }
      return 0n;
    },
  };

  return {
    calls,
    approvals,
    balances,
    publicClient,
    clientWallet,
    workerWallet,
  };
}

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

  it("prepares approvals before job creation and records public approval hashes", async () => {
    const runtime = createFakeRuntime();
    const writes: Array<{ path: string; text: string }> = [];

    const report = await prepareRelease3AAcceptanceWithRuntime({
      manifest,
      manifestPath: "deployments/atlantic-release3a.json",
      mode: "prepare",
      arbitratorMode: "contract",
      outputPath: "deployments/atlantic-release3a-acceptance.test.json",
      publicClient: runtime.publicClient,
      clientWallet: runtime.clientWallet,
      workerWallet: runtime.workerWallet,
      writeReport: (path, text) => {
        writes.push({ path, text });
      },
    });

    const totalClientContribution = buildRelease3AAcceptanceScenarios(manifest, 1_700_000_000n).reduce(
      (sum, scenario) => sum + scenario.terms.paymentAmount + scenario.terms.clientBond,
      0n,
    );
    const totalWorkerContribution = buildRelease3AAcceptanceScenarios(manifest, 1_700_000_000n).reduce(
      (sum, scenario) => sum + scenario.terms.workerBond,
      0n,
    );
    const writeCalls = runtime.calls.filter((call) => call.type === "write");
    const writeOrder = writeCalls.map((call) => call.functionName);

    expect(writeOrder.slice(0, 2)).toEqual(["approve", "approve"]);
    expect(writeOrder[2]).toBe("createJob");
    expect(writeCalls[0]?.args?.[0]).toBe(manifest.core.vault);
    expect(writeCalls[0]?.args?.[1]).toBe(totalClientContribution);
    expect(writeCalls[1]?.args?.[0]).toBe(manifest.core.vault);
    expect(writeCalls[1]?.args?.[1]).toBe(totalWorkerContribution);
    expect(report.approvals).toEqual({
      client: hash("c"),
      worker: hash("d"),
    });
    expect(report.scenarios[0].rulingCalldata).toMatch(/^0x/);
    expect(writes).toHaveLength(1);
  });

  it("rejects tampered report wallet bindings during verification", async () => {
    const runtime = createFakeRuntime();
    const tamperedReport = makePreparedReport({
      wallets: {
        client: address("9"),
        worker: address("5"),
        treasury: manifest.constructor.treasury,
        arbitrator: manifest.constructor.arbitrator,
      },
    });

    await expect(
      verifyRelease3AAcceptanceWithRuntime({
        manifest,
        manifestPath: "deployments/atlantic-release3a.json",
        outputPath: "deployments/atlantic-release3a-acceptance.test.json",
        mode: "verify",
        arbitratorMode: "contract",
        report: tamperedReport,
        publicClient: runtime.publicClient,
        clientWallet: runtime.clientWallet,
        workerWallet: runtime.workerWallet,
        writeReport: () => undefined,
      }),
    ).rejects.toThrow(/wallet|mismatch/i);
  });

  it("recomputes final balances from starting balances instead of trusting expectedFinal", async () => {
    const scenarios = buildRelease3AAcceptanceScenarios(manifest, 1_700_000_000n);
    const totals = scenarios.reduce(
      (sum, scenario) => {
        sum.client += scenario.expectedAllocation.clientDelta;
        sum.worker += scenario.expectedAllocation.workerDelta;
        sum.treasury += scenario.expectedAllocation.treasuryDelta;
        return sum;
      },
      { client: 0n, worker: 0n, treasury: 0n },
    );
    const report = makePreparedReport({
      balances: {
        starting: {
          client: "5000000000000000000000",
          worker: "5000000000000000000000",
          treasury: "0",
          vault: "0",
        },
        expectedFinal: {
          client: "1",
          worker: "2",
          treasury: "3",
          vault: "4",
        },
      },
    });
    const runtime = createFakeRuntime({
      clientBalance: BigInt(report.balances.starting.client) + totals.client,
      workerBalance: BigInt(report.balances.starting.worker) + totals.worker,
      treasuryBalance: BigInt(report.balances.starting.treasury) + totals.treasury,
    });

    const verified = await verifyRelease3AAcceptanceWithRuntime({
      manifest,
      manifestPath: "deployments/atlantic-release3a.json",
      outputPath: "deployments/atlantic-release3a-acceptance.test.json",
      mode: "verify",
      arbitratorMode: "contract",
      report,
      publicClient: runtime.publicClient,
      clientWallet: runtime.clientWallet,
      workerWallet: runtime.workerWallet,
      writeReport: () => undefined,
    });

    expect(verified.mode).toBe("verify");
    expect(verified.scenarios.every((scenario) => scenario.status === "passed")).toBe(true);
  });

  it("persists resolve and timeout tx hashes into the updated scenario output", async () => {
    const runtime = createFakeRuntime({
      receiptMode: "pending",
      currentTimestamp: 1_700_003_700n,
    });
    let serialized = "";

    await verifyRelease3AAcceptanceWithRuntime({
      manifest,
      manifestPath: "deployments/atlantic-release3a.json",
      outputPath: "deployments/atlantic-release3a-acceptance.test.json",
      mode: "verify",
      arbitratorMode: "contract",
      report: makePreparedReport(),
      publicClient: runtime.publicClient,
      clientWallet: runtime.clientWallet,
      workerWallet: runtime.workerWallet,
      writeReport: (_path, text) => {
        serialized = text;
      },
    });

    const parsed = JSON.parse(serialized) as Release3AAcceptanceReport;
    const settleScenario = parsed.scenarios.find((scenario) => scenario.id === "worker-100");
    const timeoutScenario = parsed.scenarios.find((scenario) => scenario.id === "timeout");

    expect(settleScenario?.transactions.resolveDispute).toMatch(/^0x/);
    expect(timeoutScenario?.transactions.timeoutDispute).toMatch(/^0x/);
  });
});
