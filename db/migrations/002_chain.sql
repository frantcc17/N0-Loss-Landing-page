-- params v2 (SPEC.md, "Cadena del tope" and the anti-attack experiment).

-- Habit protection (params v2): compliance history, and the quarters in which the streak grace
-- and the comeback emblems were used.
alter table participants add column complied_history boolean[] not null default '{}';
alter table participants add column streak_grace_quarter int;
alter table participants add column comeback_quarter int;

-- Variant of the anti-attack experiment the cohort was created with (even cohorts: fixes on).
alter table cohorts add column anti_attack boolean not null default false;

-- Chains and the queue to join one, as the league engine leaves them after each close.
-- One row per closed day, like cohort_vault_state, so a close reads the previous day's.
create table cohort_chain_state (
  cohort_id uuid not null references cohorts(id),
  day int not null,
  chains jsonb not null default '[]',
  queue jsonb not null default '[]',
  primary key (cohort_id, day)
);

-- Turn chosen by a real member on the first day of their chain.
create table chain_turn_choices (
  participant_id uuid not null references participants(id) on delete cascade,
  chain_id text not null,
  turn int not null check (turn >= 1),
  chosen_at timestamptz not null default now(),
  primary key (participant_id, chain_id)
);

-- Where each participant stood on the day: playing the league, waiting for a chain or in one.
alter table month_results add column in_league boolean not null default true;
-- At the cap (in a chain or its queue): played the league with the maintenance rule.
alter table month_results add column maintenance boolean not null default false;
alter table month_results add column queued boolean not null default false;
alter table month_results add column chain jsonb;

-- Chain payouts are claims like league prizes; the pool row records what went to the chains.
alter table claims add column source text not null default 'league' check (source in ('league','chain','both'));
alter table pools add column chains_cents int not null default 0;
alter table pools add column chain_leftover_cents int not null default 0;
