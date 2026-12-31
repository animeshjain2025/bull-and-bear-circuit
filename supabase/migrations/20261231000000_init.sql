-- Bull & Bear Circuit — initial schema. Apply via Supabase dashboard (SQL editor) or the "Supabase deploy" GitHub workflow.
-- Every user table is protected by Row Level Security: a user only ever sees their own rows.

create extension if not exists "pgcrypto";

-- ---------- settings (1 row per user) ----------
create table public.settings (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  capital          numeric(16,2) not null default 1000000 check (capital > 0),
  near_stop_pct    numeric(5,2)  not null default 3 check (near_stop_pct >= 0),
  near_target_pct  numeric(5,2)  not null default 3 check (near_target_pct >= 0),
  refresh_minutes  int           not null default 5 check (refresh_minutes >= 0),
  default_exchange text          not null default 'NSE' check (default_exchange in ('NSE','BSE')),
  updated_at       timestamptz   not null default now()
);

-- ---------- PM recommendations ----------
create table public.recommendations (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol         text not null check (symbol = upper(symbol) and length(symbol) between 1 and 20),
  exchange       text not null default 'NSE' check (exchange in ('NSE','BSE')),
  company_name   text,
  rec_date       date not null,
  buy_low        numeric(14,2) not null check (buy_low > 0),
  buy_high       numeric(14,2) not null,
  stop_loss      numeric(14,2) not null check (stop_loss > 0),
  target_low     numeric(14,2) not null,
  target_high    numeric(14,2) not null,
  holding_months int  not null check (holding_months > 0),
  allocation_pct numeric(5,2) not null default 0 check (allocation_pct between 0 and 100),
  rationale      text,
  decision       text not null default 'pending' check (decision in ('pending','taken','skipped')),
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint rec_levels_ok check (
    stop_loss < buy_low and buy_low <= buy_high and buy_high < target_low and target_low <= target_high
  )
);
create index recommendations_user_symbol_idx on public.recommendations (user_id, symbol);

-- ---------- transactions (the ledger; source of truth for holdings & P&L) ----------
create table public.transactions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recommendation_id uuid references public.recommendations (id) on delete set null,
  symbol            text not null check (symbol = upper(symbol)),
  type              text not null check (type in ('BUY','SELL')),
  qty               numeric(14,4) not null check (qty > 0),
  price             numeric(14,2) not null check (price > 0),
  fees              numeric(14,2) not null default 0 check (fees >= 0),
  trade_date        date not null,
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index transactions_user_symbol_date_idx on public.transactions (user_id, symbol, trade_date);

-- ---------- prices ----------
-- Shared market prices, written only by the Edge Function (service role). Readable by any signed-in user.
create table public.price_cache (
  symbol     text not null,
  exchange   text not null default 'NSE' check (exchange in ('NSE','BSE')),
  last_price numeric(14,2) not null,
  prev_close numeric(14,2),
  as_of      timestamptz not null default now(),
  source     text not null default 'yahoo',
  primary key (symbol, exchange)
);

-- Per-user manual price overrides (used when the feed is down).
create table public.manual_prices (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol     text not null,
  price      numeric(14,2) not null check (price > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

-- ---------- updated_at trigger ----------
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger recommendations_touch before update on public.recommendations
  for each row execute function public.touch_updated_at();
create trigger transactions_touch before update on public.transactions
  for each row execute function public.touch_updated_at();
create trigger settings_touch before update on public.settings
  for each row execute function public.touch_updated_at();

-- ---------- create a settings row automatically on sign-up ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.settings (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Row Level Security ----------
alter table public.settings        enable row level security;
alter table public.recommendations enable row level security;
alter table public.transactions    enable row level security;
alter table public.manual_prices   enable row level security;
alter table public.price_cache     enable row level security;

create policy "own settings"        on public.settings        for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own recommendations" on public.recommendations for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own transactions"    on public.transactions    for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own manual prices"   on public.manual_prices   for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- price_cache: read-only for users; no insert/update/delete policy => only the service role (Edge Function) can write.
create policy "read prices"         on public.price_cache     for select to authenticated using (true);
