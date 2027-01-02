-- Everyone plays in the league (decision of 2 January 2027): the first day a participant who
-- started in the control group is closed with the league. Null for whoever started in it.
alter table participants add column league_from_day int;
