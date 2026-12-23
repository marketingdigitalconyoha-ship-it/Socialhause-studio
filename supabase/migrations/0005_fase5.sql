-- SOCIALHAUS STUDIO · Fase 5: métricas, enlaces rastreados, ventas (Hotmart) e informes con IA

-- ───────────── metrics (written by the worker) ─────────────
create table public.post_metric_snapshots (
  publication_id uuid not null references public.publications (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null,
  day date not null,
  views bigint,
  reach bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  saves bigint,
  fetched_at timestamptz not null default now(),
  primary key (publication_id, day)
);
create index on public.post_metric_snapshots (user_id, day);

create table public.account_stats (
  account_id uuid not null references public.social_accounts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null,
  day date not null,
  followers bigint,
  fetched_at timestamptz not null default now(),
  primary key (account_id, day)
);
create index on public.account_stats (user_id, day);

-- ───────────── tracked links ─────────────
create table public.tracked_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10), -- built-in, no pgcrypto needed
  label text not null default '' check (length(label) <= 120),
  target_url text not null check (target_url ~* '^https://[^\s]+$' and length(target_url) <= 2000),
  product_id uuid references public.products (id) on delete set null,
  clicks bigint not null default 0,
  created_at timestamptz not null default now()
);
create table public.link_clicks (
  link_id uuid not null references public.tracked_links (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  clicks bigint not null default 0,
  primary key (link_id, day)
);
create function public.check_link_product() returns trigger language plpgsql as $$
begin
  if new.product_id is not null and not exists (select 1 from public.products p where p.id = new.product_id and p.user_id = new.user_id) then
    raise exception 'Producto no encontrado';
  end if;
  return new;
end $$;
create trigger tracked_links_product before insert or update on public.tracked_links for each row execute function public.check_link_product();

-- public redirect: counts one click and returns the destination the owner saved (nothing else)
create function public.track_click(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare l tracked_links;
begin
  if p_code is null or length(p_code) > 20 then return null; end if;
  update tracked_links set clicks = clicks + 1 where code = p_code returning * into l;
  if l.id is null then return null; end if;
  insert into link_clicks (link_id, user_id, day, clicks) values (l.id, l.user_id, current_date, 1)
  on conflict (link_id, day) do update set clicks = link_clicks.clicks + 1;
  return l.target_url;
end $$;

-- public lookup without counting (bots, previews, HEAD): returns only the destination
create function public.link_target(p_code text) returns text
language sql stable security definer set search_path = public as $$
  select target_url from tracked_links where code = p_code and length(p_code) <= 20;
$$;

-- ───────────── sales (Hotmart webhook) ─────────────
create table public.sales_integrations (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  provider text not null default 'hotmart' check (provider = 'hotmart'),
  webhook_key text not null unique default substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 48),
  hottok_hash text not null,
  created_at timestamptz not null default now(),
  last_event_at timestamptz
);
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null default 'hotmart',
  transaction text not null,
  status text not null,
  product_ext_id text,
  product_name text,
  amount numeric,
  currency text,
  sck text,
  src text,
  link_id uuid references public.tracked_links (id) on delete set null,
  occurred_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider, transaction)
);
create index on public.sales (user_id, occurred_at);

create function public.set_hotmart_hottok(p_hottok text) returns text
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if p_hottok is null or length(trim(p_hottok)) < 8 or length(p_hottok) > 200 then raise exception 'Hottok no válido'; end if;
  insert into sales_integrations (user_id, hottok_hash) values (auth.uid(), encode(sha256(convert_to(trim(p_hottok), 'UTF8')), 'hex'))
  on conflict (user_id) do update set hottok_hash = excluded.hottok_hash
  returning webhook_key into k;
  return k;
end $$;

-- public webhook: accepted only with the URL key AND the owner's Hottok; idempotent per transaction; no buyer data
create function public.record_hotmart_event(
  p_key text, p_hottok text, p_transaction text, p_status text, p_product_id text, p_product_name text,
  p_amount numeric, p_currency text, p_sck text, p_src text, p_at timestamptz
) returns void
language plpgsql security definer set search_path = public as $$
declare
  integ sales_integrations;
  link uuid;
begin
  select * into integ from sales_integrations where webhook_key = p_key;
  if integ.user_id is null or p_hottok is null or encode(sha256(convert_to(trim(p_hottok), 'UTF8')), 'hex') <> integ.hottok_hash then
    raise exception 'forbidden';
  end if;
  if p_transaction is null or length(p_transaction) > 100 or length(coalesce(p_status, '')) > 40 then raise exception 'invalid'; end if;
  if p_sck like 'sh\_%' then
    select id into link from tracked_links where code = substr(p_sck, 4) and user_id = integ.user_id;
  end if;
  insert into sales (user_id, provider, transaction, status, product_ext_id, product_name, amount, currency, sck, src, link_id, occurred_at, updated_at)
  values (integ.user_id, 'hotmart', p_transaction, lower(coalesce(p_status, 'unknown')), left(p_product_id, 100), left(p_product_name, 200),
          p_amount, left(upper(p_currency), 3), left(p_sck, 100), left(p_src, 100), link, coalesce(p_at, now()), now())
  on conflict (user_id, provider, transaction) do update set
    -- a final state (refund, chargeback, cancel) is never undone by a late or retried earlier event
    status = case when sales.status in ('refunded', 'chargeback', 'canceled') and excluded.status not in ('refunded', 'chargeback', 'canceled') then sales.status else excluded.status end,
    amount = coalesce(excluded.amount, sales.amount), currency = coalesce(excluded.currency, sales.currency),
    link_id = coalesce(sales.link_id, excluded.link_id), updated_at = now();
  update sales_integrations set last_event_at = now() where user_id = integ.user_id;
end $$;

-- worker: records the stats result without overwriting other settings keys
create function public.mark_account_stats(p_account uuid, p_error text, p_at timestamptz) returns void
language sql security definer set search_path = public as $$
  update social_accounts
     set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('stats_error', left(p_error, 300), 'stats_at', p_at)
   where id = p_account;
$$;

-- gives back the credit of an AI run that produced nothing usable
create function public.refund_ai_credit() returns void
language sql security definer set search_path = public as $$
  update usage set ai_used = greatest(ai_used - 1, 0), updated_at = now() where user_id = auth.uid() and ai_day = current_date;
$$;

-- ───────────── AI reports ─────────────
create table public.insights_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  days int not null check (days in (7, 30, 90)),
  report jsonb not null check (pg_column_size(report) < 60000),
  created_at timestamptz not null default now()
);
create index on public.insights_reports (user_id, created_at desc);

-- ───────────── RLS and grants ─────────────
alter table public.post_metric_snapshots enable row level security;
alter table public.account_stats enable row level security;
alter table public.tracked_links enable row level security;
alter table public.link_clicks enable row level security;
alter table public.sales_integrations enable row level security;
alter table public.sales enable row level security;
alter table public.insights_reports enable row level security;

create policy "own rows" on public.post_metric_snapshots for select to authenticated using (user_id = auth.uid());
create policy "own rows" on public.account_stats for select to authenticated using (user_id = auth.uid());
create policy "own rows" on public.tracked_links for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.link_clicks for select to authenticated using (user_id = auth.uid());
create policy "own rows" on public.sales_integrations for select to authenticated using (user_id = auth.uid());
create policy "own delete" on public.sales_integrations for delete to authenticated using (user_id = auth.uid());
create policy "own rows" on public.sales for select to authenticated using (user_id = auth.uid());
create policy "own rows" on public.insights_reports for select to authenticated using (user_id = auth.uid());
create policy "own insert" on public.insights_reports for insert to authenticated with check (user_id = auth.uid());

grant select on public.post_metric_snapshots, public.account_stats, public.link_clicks, public.sales, public.sales_integrations, public.insights_reports to authenticated;
grant select, delete on public.tracked_links to authenticated;
grant insert (id, label, target_url, product_id) on public.tracked_links to authenticated;
grant update (label, target_url, product_id) on public.tracked_links to authenticated;
grant delete on public.sales_integrations to authenticated;
grant insert (days, report) on public.insights_reports to authenticated;
grant all on public.post_metric_snapshots, public.account_stats, public.tracked_links, public.link_clicks, public.sales_integrations, public.sales, public.insights_reports to service_role;

revoke all on function public.track_click(text), public.record_hotmart_event(text, text, text, text, text, text, numeric, text, text, text, timestamptz), public.set_hotmart_hottok(text),
  public.mark_account_stats(uuid, text, timestamptz), public.refund_ai_credit() from public, anon, authenticated;
-- clicks are counted only by the web server (service role), after filtering previews and bots
grant execute on function public.track_click(text), public.mark_account_stats(uuid, text, timestamptz) to service_role;
grant execute on function public.record_hotmart_event(text, text, text, text, text, text, numeric, text, text, text, timestamptz), public.link_target(text) to anon, authenticated;
grant execute on function public.set_hotmart_hottok(text), public.refund_ai_credit() to authenticated;
