-- Phase 6 (SPEC.md): testnet goes behind Postgres, with a queue and retries.

-- The control group's DemoVault (the league's is cohorts.vault_contract).
alter table cohorts add column control_vault_contract text;

-- One testnet transaction per job. Jobs of the same lane (a participant, a cohort) run in
-- order; a job keeps the hash of what it sent so a retry checks it instead of sending twice.
create table chain_jobs (
  id bigserial primary key,
  lane text not null,
  kind text not null,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','running','done','failed')),
  attempts int not null default 0,
  tx_hash text,
  submitted_at timestamptz,
  last_error text,
  not_before timestamptz not null default now(),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  done_at timestamptz,
  unique_key text unique
);
create index chain_jobs_runnable on chain_jobs (status, not_before, id);
create index chain_jobs_lane on chain_jobs (lane, id);

-- Claims whose leaf is in the published Merkle tree (real winners with a testnet account).
alter table claims add column on_chain boolean not null default false;
-- The leaf's account, kept with the claim so /verify can rebuild the tree even after "Borrar mis datos".
alter table claims add column account text;

-- Hashes of the nightly close on testnet (step 7 of "Cierre nocturno").
alter table close_runs add column chain_txs jsonb not null default '[]';
