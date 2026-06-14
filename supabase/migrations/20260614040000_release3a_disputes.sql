create table public.disputes (
  job_id text primary key,
  opened_by text not null,
  claim_hash text not null,
  evidence_hash text not null,
  evidence_uri text not null,
  resolution_deadline bigint not null,
  status text not null check (status in ('open', 'resolved', 'timed_out')),
  ruling_hash text,
  settlement_hash text,
  source_block bigint not null,
  transaction_hash text not null
);

create index disputes_status_block_idx
  on public.disputes (status, source_block desc, job_id);

create table public.dispute_evidence (
  event_id text primary key,
  job_id text not null references public.disputes(job_id),
  submitted_by text not null,
  evidence_hash text not null,
  evidence_uri text not null,
  source_block bigint not null,
  transaction_hash text not null
);

create index dispute_evidence_job_block_idx
  on public.dispute_evidence (job_id, source_block, event_id);

create table public.dispute_rulings (
  job_id text primary key references public.disputes(job_id),
  ruling_hash text not null,
  client_award_bps integer not null check (client_award_bps between 0 and 10000),
  worker_award_bps integer not null check (worker_award_bps between 0 and 10000),
  client_bond_slash_bps integer not null check (client_bond_slash_bps between 0 and 10000),
  worker_bond_slash_bps integer not null check (worker_bond_slash_bps between 0 and 10000),
  constraint dispute_rulings_payment_total_check
    check (client_award_bps + worker_award_bps = 10000),
  source_block bigint not null,
  transaction_hash text not null
);

create index dispute_rulings_source_block_idx
  on public.dispute_rulings (source_block desc, job_id);

alter table public.disputes enable row level security;
alter table public.dispute_evidence enable row level security;
alter table public.dispute_rulings enable row level security;

create policy "public read disputes" on public.disputes for select to anon, authenticated using (true);
create policy "public read dispute evidence" on public.dispute_evidence for select to anon, authenticated using (true);
create policy "public read dispute rulings" on public.dispute_rulings for select to anon, authenticated using (true);

grant select on public.disputes to anon, authenticated;
grant select on public.dispute_evidence to anon, authenticated;
grant select on public.dispute_rulings to anon, authenticated;

create view public.disputes_read with (security_invoker = true) as
  select job_id, opened_by, claim_hash, evidence_hash, evidence_uri,
    resolution_deadline, status, ruling_hash, settlement_hash, source_block,
    transaction_hash
  from public.disputes;

grant select on public.disputes_read to anon, authenticated;

grant select, insert, update, delete on public.disputes to service_role;
grant select, insert, update, delete on public.dispute_evidence to service_role;
grant select, insert, update, delete on public.dispute_rulings to service_role;

create or replace function private.rewind_projection(p_from_block bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_from_block <= 0 then
    raise exception 'p_from_block must be positive';
  end if;

  delete from public.dispute_evidence;
  delete from public.dispute_rulings;
  delete from public.disputes;
  delete from public.reputation_contributions where block_number >= p_from_block;
  delete from public.job_transitions where block_number >= p_from_block;
  delete from public.receipts where block_number >= p_from_block;
  delete from public.artifacts where block_number >= p_from_block;
  delete from private.indexed_blocks where block_number >= p_from_block;
  delete from private.indexer_failures where block_number >= p_from_block;

  delete from public.reputation_aggregates;
  delete from public.agent_capabilities;
  delete from public.agents;
  delete from public.jobs;

  update private.indexer_checkpoints
    set next_block = deployment_block, last_block_hash = null, updated_at = now();
end;
$$;

revoke all on function private.rewind_projection(bigint) from public, anon, authenticated;
grant execute on function private.rewind_projection(bigint) to service_role;
