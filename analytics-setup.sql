-- Run once in Supabase: SQL Editor -> New query -> paste everything -> Run.
-- Stores anonymous website activity (no names, emails or IP addresses) for the analytics page.
create table if not exists events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  visitor_id text not null,
  session_id text not null,
  type text not null,
  path text,
  referrer text,
  source text,
  medium text,
  campaign text,
  content text,
  device text,
  browser text,
  screen_w int,
  country text,
  region text,
  city text,
  label text,
  value numeric,
  data jsonb
);
create index if not exists events_created_idx on events (created_at);
create index if not exists events_session_idx on events (session_id);
-- Lock it to the public; only your server key can read or write
alter table events enable row level security;
