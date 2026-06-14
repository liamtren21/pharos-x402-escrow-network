export type EventKind =
  | "JobTransition"
  | "ReceiptRecorded"
  | "AgentRegistered"
  | "AgentProfileUpdated"
  | "AgentActiveChanged"
  | "AgentCapabilitySet"
  | "AgentOperatorChanged"
  | "ReputationContributionRecorded"
  | "DisputeOpened"
  | "DisputeEvidenceAdded"
  | "RulingSubmitted"
  | "DisputeResolved"
  | "DisputeTimedOut";

export interface ChainEvent {
  kind: EventKind;
  blockNumber: bigint;
  blockHash: `0x${string}`;
  parentHash: `0x${string}`;
  transactionHash: `0x${string}`;
  transactionIndex: number;
  logIndex: number;
  payload: Record<string, unknown>;
}

export interface BlockCursor {
  blockNumber: bigint;
  blockHash: `0x${string}`;
  parentHash: `0x${string}`;
}

export interface IndexerCheckpoint {
  deploymentBlock: bigint;
  nextBlock: bigint;
  lastBlockHash?: `0x${string}`;
}

export type ProjectionCommand =
  | {
      table: string;
      operation: "upsert";
      conflictKey: string;
      sourceBlock: bigint;
      value: Record<string, unknown>;
    }
  | {
      table: string;
      operation: "update";
      filters: Record<string, unknown>;
      sourceBlock: bigint;
      value: Record<string, unknown>;
    };
