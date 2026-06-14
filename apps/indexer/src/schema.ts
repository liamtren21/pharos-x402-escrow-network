export const publicProjectionTables = [
  "jobs",
  "job_transitions",
  "receipts",
  "agents",
  "agent_capabilities",
  "reputation_contributions",
  "reputation_aggregates",
  "artifacts",
  "disputes",
  "dispute_evidence",
  "dispute_rulings",
] as const;

export const privateOperationalTables = [
  "indexer_checkpoints",
  "indexed_blocks",
  "x402_challenges",
  "indexer_failures",
] as const;

export const publicReadViews = [
  "jobs_read",
  "receipts_read",
  "agents_read",
  "reputation_read",
  "artifacts_read",
  "disputes_read",
] as const;
