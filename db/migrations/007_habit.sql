-- params v4 (SPEC.md, "Estrellas e insignias" and "Cohorte de enero").
-- * badges: insignias que se enseñan y nunca se canjean. Embajador se guarda una vez por persona
--   invitada que completa sus meses; Fundador sale del logro 'founder' del participante.
-- * demo_profiles.start_email_sent_at: cuándo se envió «Hoy empieza tu reto» a quien reservó plaza.
create table badges (
  id bigserial primary key,
  user_id bigint not null references account_users(id) on delete cascade,
  badge text not null check (badge in ('embajador')),
  source_user_id bigint references account_users(id) on delete set null,
  awarded_at timestamptz not null default now(),
  unique (user_id, badge, source_user_id)
);
alter table demo_profiles add column start_email_sent_at timestamptz;
