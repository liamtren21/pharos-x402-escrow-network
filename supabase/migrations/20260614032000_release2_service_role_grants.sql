grant select, insert, update, delete on private.indexer_checkpoints to service_role;
grant select, insert, update, delete on private.indexed_blocks to service_role;
grant select, insert, update, delete on private.x402_challenges to service_role;
grant select, insert, update, delete on private.indexer_failures to service_role;
grant usage, select on all sequences in schema private to service_role;

grant select, insert, update, delete on public.jobs to service_role;
grant select, insert, update, delete on public.job_transitions to service_role;
grant select, insert, update, delete on public.receipts to service_role;
grant select, insert, update, delete on public.agents to service_role;
grant select, insert, update, delete on public.agent_capabilities to service_role;
grant select, insert, update, delete on public.reputation_contributions to service_role;
grant select, insert, update, delete on public.reputation_aggregates to service_role;
grant select, insert, update, delete on public.artifacts to service_role;
