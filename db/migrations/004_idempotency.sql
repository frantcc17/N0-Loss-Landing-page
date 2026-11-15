-- Phase 7 (SPEC.md, "Seguridad"): money endpoints are idempotent with a key per request.
-- The first request with a key runs and stores its answer; a repeat gets the same answer.
create table idempotency_keys (
  user_id bigint not null,
  key text not null,
  route text not null,
  status text not null default 'running' check (status in ('running','done')),
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index idempotency_keys_created on idempotency_keys (created_at);
