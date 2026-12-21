-- Bote fundador (SPEC.md): the revenue of real rewarded ads watched in the challenge goes to the
-- first pot of N0Loss, for the first real league. Only its amount is published here, by an admin,
-- from what the ad network actually paid; the web never promises euros per video.
create table founder_pot_updates (
  id bigserial primary key,
  amount_cents bigint not null check (amount_cents >= 0),
  as_of date not null,
  note text,
  created_by text not null,
  created_at timestamptz not null default now()
);
