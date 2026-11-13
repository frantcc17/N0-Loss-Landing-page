-- 001_demo.sql: tables of the 30-day demo (SPEC.md, "Modelo de datos").
--
-- Adaptations to the SPEC schema, all intentional:
-- * The landing's user table is account_users with a BIGINT key (not users/uuid),
--   so every user reference is BIGINT. Deleting an account removes its profile and
--   leaves its league rows anonymised (user_id set to null), as the privacy section asks.
-- * cohort_vault_state and pools carry a group_name: the league and the control group
--   are accounted separately (same yield and loss; the control 30% is never distributed).
-- * pools also stores the distributed amount and the rounding carry-out to the next day.
-- * participants.excluded_from_prizes marks team accounts (SPEC.md, "Seguridad").
-- * ad_views stores when the ad was served (POST /demo/ads/:id/start) and completed.
-- * month_results stores the savings value, whether the participant won and the new achievements.
-- * Unique indexes make payroll, bonus and the day-8 expense happen once per day.

create table demo_profiles (
  user_id bigint primary key references account_users(id) on delete cascade,
  experiment_group text not null check (experiment_group in ('league','control')),
  cohort_id uuid not null,
  objective_cents int not null check (objective_cents >= 3000),
  objective_next_cents int,                -- decreases apply from the next day
  stellar_account text,                    -- G..., custodied by the backend (phase 6)
  stellar_secret_enc bytea,                -- encrypted with an environment key (phase 6)
  utm_source text, utm_campaign text, referred_by bigint,
  consent_metrics boolean not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table cohorts (
  id uuid primary key default gen_random_uuid(),
  seq serial unique,                       -- cohort number, used for the epoch
  start_date date not null unique,         -- Madrid date
  params_version text not null,
  seed text not null,                      -- decimal integer string (league engine RNG)
  vault_contract text,                     -- C..., one DemoVault per cohort (phase 6)
  current_day int not null default 1,
  closed boolean not null default false
);

alter table demo_profiles add constraint demo_profiles_cohort_fk foreign key (cohort_id) references cohorts(id);

create table participants (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references cohorts(id),
  user_id bigint references account_users(id) on delete set null,  -- null if simulated or deleted
  sim_profile text,                        -- null if real
  sim_index int,
  alias text not null,
  group_name text not null default 'league' check (group_name in ('league','control')),
  joined_day int not null default 1,
  objective_cents int not null,
  shares numeric not null default 0,
  streak int not null default 0,
  net_history_cents int[] not null default '{}',
  best_avg3_cents numeric not null default 0,
  max_savings_cents numeric not null default 0,
  achievements text[] not null default '{}',
  excluded_from_prizes boolean not null default false,
  unique (cohort_id, sim_index)
);
create unique index participants_cohort_user on participants (cohort_id, user_id) where user_id is not null;

create table cohort_vault_state (
  cohort_id uuid not null references cohorts(id),
  group_name text not null check (group_name in ('league','control')),
  day int not null,
  assets_cents bigint not null,
  total_shares numeric not null,
  high_water_price numeric not null,
  loss_mode boolean not null,
  primary key (cohort_id, group_name, day)
);

create table movements (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references participants(id) on delete cascade,
  day int not null,
  kind text not null check (kind in ('payroll','deposit','withdrawal','expense','bonus','prize')),
  cents int not null check (cents >= 0),   -- the kind gives the direction
  reason text,
  occurred_at timestamptz not null default now(),
  tx_hash text
);
create index movements_participant_day on movements (participant_id, day);
create unique index movements_once_payroll on movements (participant_id, day) where kind = 'payroll';
create unique index movements_once_bonus on movements (participant_id, day) where kind = 'bonus';
create unique index movements_once_expense on movements (participant_id, day) where kind = 'expense';

create table month_results (
  participant_id uuid not null references participants(id) on delete cascade,
  day int not null,
  net_cents int not null,
  savings_cents numeric not null,
  complied boolean not null,
  completion_at timestamptz,
  pts_constancy numeric not null, pts_improvement numeric not null, pts_streak numeric not null,
  pts_total numeric not null,
  rank int, tier int, winner boolean not null default false, prize_cents int not null default 0,
  emblems jsonb not null default '{}',     -- by source
  achievements text[] not null default '{}',
  challenge_done boolean not null default false,
  primary key (participant_id, day)
);

create table pools (
  cohort_id uuid not null references cohorts(id),
  group_name text not null check (group_name in ('league','control')),
  day int not null,
  yield_cents int not null, ads_cents int not null, sponsor_cents int not null,
  carry_in_cents int not null, total_cents int not null,
  distributed_cents int not null, carry_out_cents int not null,
  treasury_cents int not null, loss_cents int not null default 0,
  merkle_root text, epoch bigint, publish_tx text,
  primary key (cohort_id, group_name, day)
);

create table claims (
  participant_id uuid not null references participants(id) on delete cascade,
  day int not null,
  amount_cents int not null,
  leaf_index int not null,
  proof text[] not null default '{}',      -- filled in phase 5 (packages/merkle)
  claimed_at timestamptz, tx_hash text,
  primary key (participant_id, day)
);

create table ad_views (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references participants(id) on delete cascade,
  day int not null,
  ad_id text not null,
  completed boolean not null default false,
  at timestamptz not null default now(),   -- when the ad was served
  completed_at timestamptz
);
create index ad_views_participant_day on ad_views (participant_id, day);

create table survey_answers (
  user_id bigint not null references account_users(id) on delete cascade,
  day int not null, question text not null, answer text not null,
  at timestamptz not null default now(), primary key (user_id, day, question)
);

create table product_events (
  id bigserial primary key,
  anon_id text not null,                   -- salted hash of the user id
  event text not null,
  props jsonb not null default '{}',
  group_name text, cohort_id uuid, day int,
  at timestamptz not null default now()
);
create index product_events_event_at on product_events (event, at);

create table close_runs (
  cohort_id uuid not null references cohorts(id), day int not null,
  status text not null check (status in ('running','db_done','chain_done','failed')),
  started_at timestamptz not null default now(), finished_at timestamptz, error text,
  primary key (cohort_id, day)
);
