-- Run once in Supabase: SQL Editor -> New query -> paste everything -> Run.
-- Holds the ad spend you type in on the analytics page (so it can show cost per booking).
create table if not exists ad_spend (
  day date primary key,
  amount numeric not null,
  note text
);
alter table ad_spend enable row level security;
