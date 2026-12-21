-- Quarterly model (SPEC.md, "Modelo trimestral (params v3)"). The league engine keeps each
-- participant's quarter (turn, money still to put back, months complied...) in quarter_state,
-- each close's quarter and stars in month_results, and each quarter close's slots and divisions
-- in pools. v1 and v2 cohorts leave these columns null.
alter table participants add column quarter_state jsonb;
alter table month_results add column quarter jsonb;
alter table month_results add column stars jsonb;
alter table pools add column quarter jsonb;
