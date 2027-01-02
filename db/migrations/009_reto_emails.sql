-- Emails of the reto (decision of 2 January 2027): only for whoever asks for them. One reminder on
-- the days without savings and one summary at the end; the token opens the page that turns them off.
alter table demo_profiles add column email_updates boolean not null default false;
alter table demo_profiles add column email_token text unique;
alter table demo_profiles add column reminded_day int;
alter table demo_profiles add column finish_email_sent_at timestamptz;
