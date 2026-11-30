-- Run once in Supabase: SQL Editor -> New query -> paste everything -> Run.
create extension if not exists btree_gist;

create table if not exists bookings (
  id bigint generated always as identity primary key,
  product_id text not null,
  order_number text not null,
  pickup_datetime timestamptz not null,
  return_datetime timestamptz not null,
  customer_email text not null,
  status text not null default 'confirmed'
);
alter table bookings add column if not exists unit int not null default 1;
alter table bookings alter column pickup_datetime type timestamptz using pickup_datetime::timestamptz;
alter table bookings alter column return_datetime type timestamptz using return_datetime::timestamptz;

-- The database itself refuses to book the same unit twice for overlapping times
alter table bookings drop constraint if exists bookings_no_overlap;
-- A booking blocks its item until 24 hours after return (turnaround time)
create or replace function tbb_blocked(a timestamptz, b timestamptz) returns tstzrange
  language sql immutable as $$ select tstzrange(a, b + interval '24 hours') $$;
alter table bookings add constraint bookings_no_overlap exclude using gist (
  product_id with =, unit with =, tbb_blocked(pickup_datetime, return_datetime) with &&
) where (status in ('pending', 'confirmed'));

create table if not exists orders (
  order_number text primary key,
  token text not null,
  status text not null,
  customer jsonb not null,
  items jsonb not null,
  totals jsonb not null,
  payment_intent_id text,
  stripe_customer_id text,
  hold_intent_id text,
  hold_status text not null default 'none',
  hold_expires_at timestamptz,
  hold_renewed boolean not null default false,
  email_sent boolean not null default false,
  refund_cents int,
  created_at timestamptz not null default now()
);

-- Lock both tables to the public; only your server key can read or write them
alter table bookings enable row level security;
alter table orders enable row level security;
