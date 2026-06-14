import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../../../supabase/migrations/20260614040000_release3a_disputes.sql",
    import.meta.url,
  ),
  "utf8",
).toLowerCase();

const release3aProjectionTables = [
  "disputes",
  "dispute_evidence",
  "dispute_rulings",
] as const;

const release3aReadViews = ["disputes_read"] as const;

describe("Release 3A Supabase dispute schema", () => {
  it("adds the dispute projection tables and read view", () => {
    for (const table of release3aProjectionTables) {
      expect(migration).toContain(`create table public.${table}`);
    }
    for (const view of release3aReadViews) {
      expect(migration).toContain(`create view public.${view} with (security_invoker = true)`);
    }
  });

  it("enables select access and projection rewind cleanup", () => {
    expect(migration).toContain("alter table public.disputes enable row level security");
    expect(migration).toContain("alter table public.dispute_evidence enable row level security");
    expect(migration).toContain("alter table public.dispute_rulings enable row level security");
    expect(migration).toContain("grant select on public.disputes to anon, authenticated");
    expect(migration).toContain("grant select on public.disputes_read to anon, authenticated");
    expect(migration).toContain("delete from public.disputes");
    expect(migration).toContain("delete from public.dispute_evidence");
    expect(migration).toContain("delete from public.dispute_rulings");
  });
});
