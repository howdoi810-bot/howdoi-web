-- Private application schema. Use a server-only Postgres connection, never expose
-- this schema through PostgREST. The migration owner (postgres) runs the backend.
begin;
create schema cart_check;
revoke all on schema cart_check from public;
set local search_path = cart_check, pg_catalog;

create table settings (
  singleton boolean primary key default true check (singleton),
  accept_interest boolean not null default false,
  accept_orders boolean not null default false,
  capacity smallint not null default 2 check (capacity in (1,2)),
  check (not accept_orders or accept_interest)
);
insert into settings default values;

create table customers (
  id uuid primary key default gen_random_uuid(),
  email text unique not null
);
create table requests (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique,
  customer_id uuid not null references customers,
  name text not null, url text not null, variant text not null, price numeric(11,2) not null check (price>0),
  concern text not null, time_zone text not null,
  mode text not null check (mode in ('interest','orders')),
  terms_version text not null, created_at timestamptz not null default now(),
  verified_at timestamptz
);
create index on requests (customer_id,created_at);
create table orders (
  id uuid primary key references requests on delete cascade,
  code text not null unique,
  version integer not null default 1,
  status text not null check (status in ('interested','pending_review','needs_information','awaiting_payment','paid',
    'in_progress','delivered','completed','declined','cancelled','refunded')),
  approved_at timestamptz, invoice text unique, invoice_at timestamptz,
  due_at timestamptz, delivered_at timestamptz,
  notes text not null default '', minutes integer not null default 0 check (minutes>=0),
  customer_message text,
  check (status not in ('awaiting_payment','paid','in_progress','delivered','completed','refunded')
    or (invoice is not null and approved_at is not null and invoice_at is not null))
);
create index on orders(status);
create table transactions (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references orders,
  kind text not null check (kind in ('payment','refund')), reference text unique not null,
  amount_cents integer not null check (amount_cents=11900), currency text not null default 'USD' check (currency='USD'),
  fee_cents integer not null default 0 check (fee_cents between 0 and amount_cents),
  reason text, created_at timestamptz not null default now(), unique (order_id,kind)
);
create table reports (
  id uuid primary key, order_id uuid not null references orders, version integer not null,
  path text not null unique, created_at timestamptz not null default now(),
  delivered_at timestamptz, deleted_at timestamptz, unique(order_id,version)
);
create table events (
  id bigint generated always as identity primary key,
  order_id uuid references orders on delete cascade,
  action text not null, actor text not null, created_at timestamptz not null default now()
);
create index on events(order_id,created_at);
create table emails (
  id uuid primary key, order_id uuid not null references orders on delete cascade,
  kind text not null check (kind in ('verify','received','owner','update','report','access')),
  state text not null default 'pending' check (state in ('pending','sending','sent','failed','superseded')),
  token_hash text unique, summary text not null, attempts integer not null default 0,
  created_at timestamptz not null default now(), attempted_at timestamptz, sent_at timestamptz
);
create index on emails(order_id,created_at);
create index on emails(created_at) where state <> 'sent';
create table rate_limits (
  key text primary key, hits integer not null default 1, expires_at timestamptz not null
);
create index on rate_limits(expires_at);
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname='cart_check' loop
    execute format('alter table cart_check.%I enable row level security', t);
  end loop;
  if exists(select 1 from pg_roles where rolname='anon') then
    revoke all on schema cart_check from anon, authenticated;
    revoke all on all tables in schema cart_check from anon, authenticated;
  end if;
end $$;
commit;
