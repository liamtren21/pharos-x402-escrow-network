import { describe, expect, it } from "vitest";

import {
  advanceCheckpoint,
  nextBlockRange,
  projectEvents,
  requiresRewind,
  rewindCheckpoint,
  type ChainEvent,
  type IndexerCheckpoint,
} from "../src/index.js";

const event = (overrides: Partial<ChainEvent> = {}): ChainEvent => ({
  kind: "JobTransition",
  blockNumber: 101n,
  blockHash: "0x101",
  parentHash: "0x100",
  transactionHash: "0xaaa",
  transactionIndex: 0,
  logIndex: 0,
  payload: { jobId: "0xjob", nextState: 1 },
  ...overrides,
});

describe("replayable indexer core", () => {
  it("deduplicates repeated log delivery", () => {
    expect(projectEvents([event(), event()])).toHaveLength(1);
  });

  it("projects deterministically regardless of input order", () => {
    const first = event();
    const second = event({
      transactionHash: "0xbbb",
      transactionIndex: 1,
      logIndex: 1,
      kind: "ReceiptRecorded",
      payload: { jobId: "0xjob", receiptHash: "0xreceipt" },
    });

    expect(projectEvents([first, second])).toEqual(projectEvents([second, first]));
  });

  it("recovers checkpoints using bounded block ranges", () => {
    const checkpoint: IndexerCheckpoint = {
      deploymentBlock: 100n,
      nextBlock: 101n,
      lastBlockHash: "0x100",
    };

    expect(nextBlockRange(checkpoint, 200n, 25n)).toEqual({
      fromBlock: 101n,
      toBlock: 125n,
    });
    expect(
      advanceCheckpoint(checkpoint, {
        blockNumber: 125n,
        blockHash: "0x125",
        parentHash: "0x124",
      }),
    ).toEqual({
      deploymentBlock: 100n,
      nextBlock: 126n,
      lastBlockHash: "0x125",
    });
  });

  it("detects a reorg and rewinds to the deployment block", () => {
    const checkpoint: IndexerCheckpoint = {
      deploymentBlock: 100n,
      nextBlock: 126n,
      lastBlockHash: "0x125",
    };
    expect(
      requiresRewind(checkpoint, {
        blockNumber: 126n,
        blockHash: "0x126-fork",
        parentHash: "0x125-fork",
      }),
    ).toBe(true);
    expect(rewindCheckpoint(checkpoint)).toEqual({
      deploymentBlock: 100n,
      nextBlock: 100n,
    });
  });

  it("projects disputes into append-only evidence and partial terminal updates", () => {
    const disputeJob = `0x${"aa".repeat(32)}` as const;
    const disputeTx = `0x${"11".repeat(32)}` as const;
    const evidenceTx = `0x${"22".repeat(32)}` as const;
    const rulingTx = `0x${"33".repeat(32)}` as const;
    const timedOutTx = `0x${"44".repeat(32)}` as const;

    const commands = projectEvents([
      {
        kind: "DisputeTimedOut",
        blockNumber: 105n,
        blockHash: "0x105",
        parentHash: "0x104",
        transactionHash: timedOutTx,
        transactionIndex: 3,
        logIndex: 0,
        payload: {
          jobId: disputeJob,
          settlementHash: `0x${"55".repeat(32)}`,
        },
      } as ChainEvent,
      {
        kind: "RulingSubmitted",
        blockNumber: 103n,
        blockHash: "0x103",
        parentHash: "0x102",
        transactionHash: rulingTx,
        transactionIndex: 2,
        logIndex: 1,
        payload: {
          jobId: disputeJob,
          rulingHash: `0x${"66".repeat(32)}`,
          clientAwardBps: 2500,
          workerAwardBps: 5000,
          clientBondSlashBps: 1000,
          workerBondSlashBps: 1500,
        },
      } as ChainEvent,
      {
        kind: "DisputeEvidenceAdded",
        blockNumber: 102n,
        blockHash: "0x102",
        parentHash: "0x101",
        transactionHash: evidenceTx,
        transactionIndex: 1,
        logIndex: 0,
        payload: {
          jobId: disputeJob,
          submittedBy: `0x${"77".repeat(20)}`,
          evidenceHash: `0x${"88".repeat(32)}`,
          evidenceURI: "ipfs://evidence-2",
        },
      } as ChainEvent,
      {
        kind: "DisputeOpened",
        blockNumber: 101n,
        blockHash: "0x101",
        parentHash: "0x100",
        transactionHash: disputeTx,
        transactionIndex: 0,
        logIndex: 0,
        payload: {
          jobId: disputeJob,
          openedBy: `0x${"99".repeat(20)}`,
          claimHash: `0x${"01".repeat(32)}`,
          evidenceHash: `0x${"02".repeat(32)}`,
          evidenceURI: "ipfs://evidence-1",
          resolutionDeadline: 7200n,
        },
      } as ChainEvent,
    ]);

    expect(commands).toHaveLength(5);
    expect(commands[0]).toMatchObject({
      table: "disputes",
      operation: "upsert",
      conflictKey: disputeJob,
      sourceBlock: 101n,
      value: {
        job_id: disputeJob,
        opened_by: `0x${"99".repeat(20)}`,
        claim_hash: `0x${"01".repeat(32)}`,
        evidence_hash: `0x${"02".repeat(32)}`,
        evidence_uri: "ipfs://evidence-1",
        resolution_deadline: 7200n,
        status: "open",
        source_block: 101n,
        transaction_hash: disputeTx,
      },
    });
    expect(commands[1]).toMatchObject({
      table: "dispute_evidence",
      operation: "upsert",
      conflictKey: `${evidenceTx}:0`,
      sourceBlock: 102n,
      value: {
        event_id: `${evidenceTx}:0`,
        job_id: disputeJob,
        submitted_by: `0x${"77".repeat(20)}`,
        evidence_hash: `0x${"88".repeat(32)}`,
        evidence_uri: "ipfs://evidence-2",
        source_block: 102n,
        transaction_hash: evidenceTx,
      },
    });
    expect(commands[2]).toMatchObject({
      table: "disputes",
      operation: "update",
      filters: { job_id: disputeJob },
      sourceBlock: 102n,
      value: {
        evidence_hash: `0x${"88".repeat(32)}`,
        evidence_uri: "ipfs://evidence-2",
        source_block: 102n,
        transaction_hash: evidenceTx,
      },
    });
    expect(commands[3]).toMatchObject({
      table: "dispute_rulings",
      operation: "upsert",
      conflictKey: disputeJob,
      sourceBlock: 103n,
      value: {
        job_id: disputeJob,
        ruling_hash: `0x${"66".repeat(32)}`,
        client_award_bps: 2500,
        worker_award_bps: 5000,
        client_bond_slash_bps: 1000,
        worker_bond_slash_bps: 1500,
        source_block: 103n,
        transaction_hash: rulingTx,
      },
    });
    expect(commands[4]).toMatchObject({
      table: "disputes",
      operation: "update",
      filters: { job_id: disputeJob },
      sourceBlock: 105n,
      value: {
        status: "timed_out",
        settlement_hash: `0x${"55".repeat(32)}`,
        source_block: 105n,
        transaction_hash: timedOutTx,
      },
    });
    expect(commands[4].value).not.toHaveProperty("opened_by");
    expect(commands[4].value).not.toHaveProperty("claim_hash");
  });

  it("orders same-block dispute events by transaction index instead of lexical hash", () => {
    const disputeJob = `0x${"cc".repeat(32)}` as const;
    const commands = projectEvents([
      {
        kind: "DisputeEvidenceAdded",
        blockNumber: 300n,
        blockHash: "0x300",
        parentHash: "0x2ff",
        transactionHash: `0x${"00".repeat(32)}`,
        transactionIndex: 2,
        logIndex: 0,
        payload: {
          jobId: disputeJob,
          submittedBy: `0x${"77".repeat(20)}`,
          evidenceHash: `0x${"88".repeat(32)}`,
          evidenceURI: "ipfs://evidence-after",
        },
      } as ChainEvent,
      {
        kind: "DisputeOpened",
        blockNumber: 300n,
        blockHash: "0x300",
        parentHash: "0x2ff",
        transactionHash: `0x${"ff".repeat(32)}`,
        transactionIndex: 1,
        logIndex: 0,
        payload: {
          jobId: disputeJob,
          openedBy: `0x${"99".repeat(20)}`,
          claimHash: `0x${"01".repeat(32)}`,
          evidenceHash: `0x${"02".repeat(32)}`,
          evidenceURI: "ipfs://evidence-open",
          resolutionDeadline: 7200n,
        },
      } as ChainEvent,
      {
        kind: "DisputeTimedOut",
        blockNumber: 300n,
        blockHash: "0x300",
        parentHash: "0x2ff",
        transactionHash: `0x${"11".repeat(32)}`,
        transactionIndex: 3,
        logIndex: 0,
        payload: {
          jobId: disputeJob,
          settlementHash: `0x${"55".repeat(32)}`,
        },
      } as ChainEvent,
    ]);

    expect(commands[0]).toMatchObject({
      table: "disputes",
      operation: "upsert",
      value: expect.objectContaining({
        status: "open",
      }),
    });
    expect(commands[1]).toMatchObject({
      table: "dispute_evidence",
      operation: "upsert",
    });
    expect(commands[2]).toMatchObject({
      table: "disputes",
      operation: "update",
      value: expect.objectContaining({
        evidence_hash: `0x${"88".repeat(32)}`,
        evidence_uri: "ipfs://evidence-after",
      }),
    });
    expect(commands[3]).toMatchObject({
      table: "disputes",
      operation: "update",
      value: expect.objectContaining({
        settlement_hash: `0x${"55".repeat(32)}`,
        status: "timed_out",
      }),
    });
  });

  it("projects a resolved dispute without rewriting the opening fields", () => {
    const disputeJob = `0x${"bb".repeat(32)}` as const;
    const disputeTx = `0x${"12".repeat(32)}` as const;
    const resolvedTx = `0x${"34".repeat(32)}` as const;

    const commands = projectEvents([
      {
        kind: "DisputeResolved",
        blockNumber: 202n,
        blockHash: "0x202",
        parentHash: "0x201",
        transactionHash: resolvedTx,
        transactionIndex: 1,
        logIndex: 0,
        payload: {
          jobId: disputeJob,
          rulingHash: `0x${"56".repeat(32)}`,
          settlementHash: `0x${"78".repeat(32)}`,
        },
      } as ChainEvent,
      {
        kind: "DisputeOpened",
        blockNumber: 201n,
        blockHash: "0x201",
        parentHash: "0x200",
        transactionHash: disputeTx,
        transactionIndex: 0,
        logIndex: 0,
        payload: {
          jobId: disputeJob,
          openedBy: `0x${"ab".repeat(20)}`,
          claimHash: `0x${"cd".repeat(32)}`,
          evidenceHash: `0x${"ef".repeat(32)}`,
          evidenceURI: "ipfs://evidence-open",
          resolutionDeadline: 7201n,
        },
      } as ChainEvent,
    ]);

    expect(commands).toHaveLength(2);
    expect(commands[0].value).toMatchObject({
      job_id: disputeJob,
      opened_by: `0x${"ab".repeat(20)}`,
      claim_hash: `0x${"cd".repeat(32)}`,
      evidence_hash: `0x${"ef".repeat(32)}`,
      evidence_uri: "ipfs://evidence-open",
      resolution_deadline: 7201n,
      status: "open",
    });
    expect(commands[1]).toMatchObject({
      table: "disputes",
      operation: "update",
      filters: { job_id: disputeJob },
      sourceBlock: 202n,
      value: {
        status: "resolved",
        ruling_hash: `0x${"56".repeat(32)}`,
        settlement_hash: `0x${"78".repeat(32)}`,
        source_block: 202n,
        transaction_hash: resolvedTx,
      },
    });
  });
});
