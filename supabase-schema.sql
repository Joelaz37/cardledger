-- CardLedger database schema (Supabase / Postgres)
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  player text not null,
  year int,
  set_name text,
  card_number text,
  sport text,
  grader text default 'Raw',
  grade text,
  cost numeric(10,2) not null default 0,
  purchase_date date not null default current_date,
  source text,
  list_price numeric(10,2),
  status text not null default 'in_stock' check (status in ('in_stock','listed','sold')),
  sold_price numeric(10,2),
  sold_date date,
  platform text,
  fees numeric(10,2) default 0,
  shipping numeric(10,2) default 0,
  notes text,
  created_at timestamptz not null default now()
);
create index cards_user_idx on public.cards(user_id);
alter table public.cards enable row level security;
create policy "own cards select" on public.cards for select to authenticated using ((select auth.uid()) = user_id);
create policy "own cards insert" on public.cards for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own cards update" on public.cards for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own cards delete" on public.cards for delete to authenticated using ((select auth.uid()) = user_id);

create table public.seller_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  business_name text default 'My Card Shop',
  fee_pct numeric(5,2) not null default 13.25,
  fee_fixed numeric(6,2) not null default 0.40,
  target_margin numeric(5,2) not null default 25,
  aging_days int not null default 60,
  ship_default numeric(6,2) not null default 1.00
);
alter table public.seller_settings enable row level security;
create policy "own settings all" on public.seller_settings for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
