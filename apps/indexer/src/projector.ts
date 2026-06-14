import { canonicalizeEvents, eventId } from "./decoder.js";
import type { ChainEvent, ProjectionCommand } from "./types.js";

const rowBase = (event: ChainEvent) => ({
  source_block: event.blockNumber,
  transaction_hash: event.transactionHash,
});

const disputeJobId = (event: ChainEvent): string => String(event.payload.jobId);

const projectDisputeOpened = (event: ChainEvent): ProjectionCommand => ({
  table: "disputes",
  operation: "upsert",
  conflictKey: disputeJobId(event),
  sourceBlock: event.blockNumber,
  value: {
    job_id: disputeJobId(event),
    opened_by: String(event.payload.openedBy),
    claim_hash: String(event.payload.claimHash),
    evidence_hash: String(event.payload.evidenceHash),
    evidence_uri: String(event.payload.evidenceURI),
    resolution_deadline: event.payload.resolutionDeadline,
    status: "open",
    ...rowBase(event),
  },
});

const projectDisputeEvidence = (event: ChainEvent): ProjectionCommand[] => {
  const jobId = disputeJobId(event);
  const evidenceRow = {
    event_id: eventId(event),
    job_id: jobId,
    submitted_by: String(event.payload.submittedBy),
    evidence_hash: String(event.payload.evidenceHash),
    evidence_uri: String(event.payload.evidenceURI),
    ...rowBase(event),
  };
  return [
    {
      table: "dispute_evidence",
      operation: "upsert",
      conflictKey: evidenceRow.event_id,
      sourceBlock: event.blockNumber,
      value: evidenceRow,
    },
    {
      table: "disputes",
      operation: "update",
      filters: { job_id: jobId },
      sourceBlock: event.blockNumber,
      value: {
        evidence_hash: evidenceRow.evidence_hash,
        evidence_uri: evidenceRow.evidence_uri,
        ...rowBase(event),
      },
    },
  ];
};

const projectDisputeRuling = (event: ChainEvent): ProjectionCommand => ({
  table: "dispute_rulings",
  operation: "upsert",
  conflictKey: disputeJobId(event),
  sourceBlock: event.blockNumber,
  value: {
    job_id: disputeJobId(event),
    ruling_hash: String(event.payload.rulingHash),
    client_award_bps: event.payload.clientAwardBps,
    worker_award_bps: event.payload.workerAwardBps,
    client_bond_slash_bps: event.payload.clientBondSlashBps,
    worker_bond_slash_bps: event.payload.workerBondSlashBps,
    ...rowBase(event),
  },
});

const projectDisputeTerminalUpdate = (
  event: ChainEvent,
  status: "resolved" | "timed_out",
): ProjectionCommand => ({
  table: "disputes",
  operation: "update",
  filters: { job_id: disputeJobId(event) },
  sourceBlock: event.blockNumber,
  value: {
    status,
    ...(event.kind === "DisputeResolved"
      ? {
          ruling_hash: String(event.payload.rulingHash),
        }
      : {}),
    settlement_hash: String(event.payload.settlementHash),
    ...rowBase(event),
  },
});

const projectEvent = (event: ChainEvent): ProjectionCommand[] => {
  switch (event.kind) {
    case "DisputeOpened":
      return [projectDisputeOpened(event)];
    case "DisputeEvidenceAdded":
      return projectDisputeEvidence(event);
    case "RulingSubmitted":
      return [projectDisputeRuling(event)];
    case "DisputeResolved":
      return [projectDisputeTerminalUpdate(event, "resolved")];
    case "DisputeTimedOut":
      return [projectDisputeTerminalUpdate(event, "timed_out")];
    case "JobTransition":
    case "ReceiptRecorded":
    case "AgentRegistered":
    case "AgentProfileUpdated":
    case "AgentActiveChanged":
    case "AgentCapabilitySet":
    case "AgentOperatorChanged":
    case "ReputationContributionRecorded":
      break;
  }
  return [];
};

export function projectEvents(events: readonly ChainEvent[]): ProjectionCommand[] {
  return canonicalizeEvents(events).flatMap((event) => {
    if (event.kind === "JobTransition") {
      return [
        {
          table: "job_transitions",
          operation: "upsert",
          conflictKey: eventId(event),
          sourceBlock: event.blockNumber,
          value: {
            ...event.payload,
            blockNumber: event.blockNumber.toString(),
            transactionHash: event.transactionHash,
            logIndex: event.logIndex,
            eventName: event.kind,
          },
        },
      ];
    }
    if (event.kind === "ReceiptRecorded") {
      return [
        {
          table: "receipts",
          operation: "upsert",
          conflictKey: String(event.payload.jobId),
          sourceBlock: event.blockNumber,
          value: {
            ...event.payload,
            blockNumber: event.blockNumber.toString(),
            transactionHash: event.transactionHash,
            logIndex: event.logIndex,
            eventName: event.kind,
          },
        },
      ];
    }
    if (event.kind === "AgentRegistered" || event.kind === "AgentProfileUpdated" || event.kind === "AgentActiveChanged" || event.kind === "AgentOperatorChanged") {
      const conflictKey = String(event.payload.agentId);
      return [
        {
          table: "agents",
          operation: "upsert",
          conflictKey,
          sourceBlock: event.blockNumber,
          value: {
            ...event.payload,
            blockNumber: event.blockNumber.toString(),
            transactionHash: event.transactionHash,
            logIndex: event.logIndex,
            eventName: event.kind,
          },
        },
      ];
    }
    if (event.kind === "AgentCapabilitySet") {
      return [
        {
          table: "agent_capabilities",
          operation: "upsert",
          conflictKey: `${String(event.payload.agentId)}:${String(event.payload.capabilityHash)}`,
          sourceBlock: event.blockNumber,
          value: {
            ...event.payload,
            blockNumber: event.blockNumber.toString(),
            transactionHash: event.transactionHash,
            logIndex: event.logIndex,
            eventName: event.kind,
          },
        },
      ];
    }
    if (event.kind === "ReputationContributionRecorded") {
      return [
        {
          table: "reputation_contributions",
          operation: "upsert",
          conflictKey: String(event.payload.receiptHash),
          sourceBlock: event.blockNumber,
          value: {
            ...event.payload,
            blockNumber: event.blockNumber.toString(),
            transactionHash: event.transactionHash,
            logIndex: event.logIndex,
            eventName: event.kind,
          },
        },
      ];
    }
    return projectEvent(event);
  });
}
