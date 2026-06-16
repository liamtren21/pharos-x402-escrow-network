create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table private.indexer_checkpoints (
  indexer_name text primary key,
  deployment_block bigint not null check (deployment_block > 0),
  next_block bigint not null check (next_block > 0),
  last_block_hash text,
  updated_at timestamptz not null default now()
);

create table private.indexed_blocks (
  block_number bigint primary key,
  block_hash text not null unique,
  parent_hash text not null,
  indexed_at timestamptz not null default now()
);

create table private.x402_challenges (
  nonce text primary key,
  challenge_hash text not null unique,
  resource text not null,
  client_address text,
  payload jsonb not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table private.indexer_failures (
  id bigint generated always as identity primary key,
  block_number bigint,
  tx_hash text,
  log_index integer,
  event_name text,
  error_message text not null,
  event_payload jsonb,
  created_at timestamptz not null default now()
);

create table public.jobs (
  job_id text primary key,
  client_address text not null,
  worker_address text,
  state smallint not null,
  payment_token text not null,
  payment_amount numeric(78, 0) not null,
  artifact_hash text,
  source_block bigint not null,
  source_tx text not null,
  source_log_index integer not null,
  updated_at timestamptz not null default now()
);

create table public.job_transitions (
  tx_hash text not null,
  log_index integer not null,
  block_number bigint not null,
  job_id text not null,
  previous_state smallint,
  next_state smallint not null,
  event_name text not null,
  payload jsonb not null,
  primary key (tx_hash, log_index)
);

create index job_transitions_job_id_block_idx
  on public.job_transitions (job_id, block_number, log_index);

create table public.receipts (
  job_id text primary key,
  receipt_hash text not null unique,
  terminal_state smallint not null,
  payment_amount numeric(78, 0) not null,
  payload jsonb not null,
  block_number bigint not null,
  tx_hash text not null,
  log_index integer not null
);

create table public.agents (
  agent_id text primary key,
  operator_address text not null,
  metadata_hash text not null,
  endpoint_hash text not null,
  active boolean not null,
  version bigint not null,
  source_block bigint not null,
  source_tx text not null,
  source_log_index integer not null,
  updated_at timestamptz not null default now()
);

create table public.agent_capabilities (
  agent_id text not null,
  capability_hash text not null,
  enabled boolean not null,
  source_block bigint not null,
  source_tx text not null,
  source_log_index integer not null,
  primary key (agent_id, capability_hash)
);

create table public.reputation_contributions (
  receipt_hash text primary key,
  job_id text not null,
  agent_address text not null,
  verified boolean not null,
  disputed boolean not null,
  value_settled numeric(78, 0) not null,
  response_seconds bigint not null,
  block_number bigint not null,
  tx_hash text not null,
  log_index integer not null
);

create index reputation_contributions_agent_idx
  on public.reputation_contributions (agent_address, block_number);

create table public.reputation_aggregates (
  agent_address text primary key,
  completed_jobs bigint not null,
  verified_jobs bigint not null,
  disputed_jobs bigint not null,
  total_value_settled numeric(78, 0) not null,
  cumulative_response_seconds numeric(78, 0) not null,
  source_block bigint not null,
  updated_at timestamptz not null default now()
);

create table public.artifacts (
  blob_id text primary key,
  job_id text,
  plaintext_hash text not null,
  ciphertext_hash text not null,
  encryption text not null check (encryption = 'AES-256-GCM'),
  size_bytes bigint not null check (size_bytes > 0),
  walrus_network text not null check (walrus_network = 'testnet'),
  block_number bigint,
  created_at timestamptz not null default now()
);

alter table public.jobs enable row level security;
alter table public.job_transitions enable row level security;
alter table public.receipts enable row level security;
alter table public.agents enable row level security;
alter table public.agent_capabilities enable row level security;
alter table public.reputation_contributions enable row level security;
alter table public.reputation_aggregates enable row level security;
alter table public.artifacts enable row level security;

create policy "public read jobs" on public.jobs for select to anon, authenticated using (true);
create policy "public read job transitions" on public.job_transitions for select to anon, authenticated using (true);
create policy "public read receipts" on public.receipts for select to anon, authenticated using (true);
create policy "public read agents" on public.agents for select to anon, authenticated using (true);
create policy "public read agent capabilities" on public.agent_capabilities for select to anon, authenticated using (true);
create policy "public read reputation contributions" on public.reputation_contributions for select to anon, authenticated using (true);
create policy "public read reputation aggregates" on public.reputation_aggregates for select to anon, authenticated using (true);
create policy "public read artifacts" on public.artifacts for select to anon, authenticated using (true);

revoke all on all tables in schema public from anon, authenticated;
grant select on public.jobs, public.job_transitions, public.receipts, public.agents,
  public.agent_capabilities, public.reputation_contributions,
  public.reputation_aggregates, public.artifacts to anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

create view public.jobs_read with (security_invoker = true) as
  select job_id, client_address, worker_address, state, payment_token,
    payment_amount, artifact_hash, source_block, updated_at
  from public.jobs;

create view public.receipts_read with (security_invoker = true) as
  select job_id, receipt_hash, terminal_state, payment_amount, payload, block_number
  from public.receipts;

create view public.agents_read with (security_invoker = true) as
  select agent_id, operator_address, metadata_hash, endpoint_hash, active, version,
    source_block, updated_at
  from public.agents;

create view public.reputation_read with (security_invoker = true) as
  select agent_address, completed_jobs, verified_jobs, disputed_jobs,
    total_value_settled, cumulative_response_seconds, source_block, updated_at
  from public.reputation_aggregates;

create view public.artifacts_read with (security_invoker = true) as
  select blob_id, job_id, plaintext_hash, ciphertext_hash, encryption, size_bytes,
    walrus_network, block_number, created_at
  from public.artifacts;

grant select on public.jobs_read to anon, authenticated;
grant select on public.receipts_read to anon, authenticated;
grant select on public.agents_read to anon, authenticated;
grant select on public.reputation_read to anon, authenticated;
grant select on public.artifacts_read to anon, authenticated;

create function private.rewind_projection(p_from_block bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_from_block <= 0 then
    raise exception 'p_from_block must be positive';
  end if;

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
