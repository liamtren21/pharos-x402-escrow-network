import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../../../supabase/migrations/20260614030000_release2_projection.sql",
    import.meta.url,
  ),
  "utf8",
).toLowerCase();

const release2ProjectionTables = [
  "jobs",
  "job_transitions",
  "receipts",
  "agents",
  "agent_capabilities",
  "reputation_contributions",
  "reputation_aggregates",
  "artifacts",
] as const;

const release2OperationalTables = [
  "indexer_checkpoints",
  "indexed_blocks",
  "x402_challenges",
  "indexer_failures",
] as const;

const release2ReadViews = [
  "jobs_read",
  "receipts_read",
  "agents_read",
  "reputation_read",
  "artifacts_read",
] as const;

describe("Release 2 Supabase schema", () => {
  it("creates every projection and operational table", () => {
    for (const table of release2ProjectionTables) {
      expect(migration).toContain(`create table public.${table}`);
      expect(migration).toContain(`alter table public.${table} enable row level security`);
    }
    for (const table of release2OperationalTables) {
      expect(migration).toContain(`create table private.${table}`);
    }
  });

  it("exposes only security-invoker read views", () => {
    for (const view of release2ReadViews) {
      expect(migration).toContain(
        `create view public.${view} with (security_invoker = true)`,
      );
      expect(migration).toContain(`grant select on public.${view} to anon, authenticated`);
    }
    expect(migration).toContain("revoke all on all tables in schema private from public");
  });

  it("supports deterministic reorg rewind", () => {
    expect(migration).toContain("create function private.rewind_projection");
    expect(migration).toContain("delete from private.indexed_blocks");
    expect(migration).toContain("delete from public.reputation_contributions");
    expect(migration).toContain("delete from public.job_transitions");
  });
});
