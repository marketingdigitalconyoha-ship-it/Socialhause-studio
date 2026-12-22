-- SOCIALHAUS STUDIO · Fase 2: productos, carruseles, campañas y créditos de IA

-- ───────────── products ─────────────
create table public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  price numeric check (price is null or price >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  description text not null default '' check (length(description) <= 2000),
  benefits text[] not null default '{}',
  audience text not null default '' check (length(audience) <= 400),
  buy_url text not null default '' check (buy_url = '' or buy_url ~* '^https://'),
  promotion text not null default '' check (length(promotion) <= 300),
  photos text[] not null default '{}' check (cardinality(photos) <= 8),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.products (user_id, created_at desc);

-- ───────────── carousels ─────────────
create table public.carousels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null default 'Carrusel' check (length(title) <= 160),
  style text not null default 'minimalista' check (style in ('minimalista', 'editorial', 'beauty', 'luxury', 'educativo', 'motivacional', 'comercial')),
  source_kind text not null default 'tema' check (source_kind in ('tema', 'proyecto', 'producto', 'campana')),
  project_id uuid references public.projects (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  slides jsonb not null default '[]',
  theme jsonb not null default '{}',
  caption text not null default '',
  hashtags text[] not null default '{}',
  status text not null default 'borrador' check (status in ('borrador', 'aprobado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.carousels (user_id, updated_at desc);

-- ───────────── campaigns ─────────────
create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  name text not null check (length(name) between 1 and 160),
  goal text not null check (goal in ('lanzamiento', 'venta_continua', 'promocion')),
  days int not null check (days in (7, 14, 30)),
  plan jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.campaigns (user_id, created_at desc);

-- ───────────── ownership checks ─────────────
create function public.check_fase2_refs() returns trigger language plpgsql as $$
declare ph text;
begin
  if tg_table_name = 'products' then
    foreach ph in array new.photos loop
      if ph not like new.user_id::text || '/%' or ph like '%..%' then raise exception 'Ruta de foto no válida'; end if;
    end loop;
  elsif tg_table_name = 'carousels' then
    if new.product_id is not null and not exists (select 1 from public.products x where x.id = new.product_id and x.user_id = new.user_id) then
      raise exception 'Producto no encontrado';
    end if;
    if new.project_id is not null and not exists (select 1 from public.projects x where x.id = new.project_id and x.user_id = new.user_id) then
      raise exception 'Proyecto no encontrado';
    end if;
  elsif tg_table_name = 'campaigns' then
    if not exists (select 1 from public.products x where x.id = new.product_id and x.user_id = new.user_id) then
      raise exception 'Producto no encontrado';
    end if;
  end if;
  return new;
end $$;
create trigger products_refs before insert or update on public.products for each row execute function public.check_fase2_refs();
create trigger carousels_refs before insert or update on public.carousels for each row execute function public.check_fase2_refs();
create trigger campaigns_refs before insert or update on public.campaigns for each row execute function public.check_fase2_refs();

alter table public.products enable row level security;
alter table public.carousels enable row level security;
alter table public.campaigns enable row level security;
create policy "own rows" on public.products for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.carousels for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.campaigns for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, delete on public.products, public.carousels, public.campaigns to authenticated;
grant insert (id, name, price, currency, description, benefits, audience, buy_url, promotion, photos) on public.products to authenticated;
grant update (name, price, currency, description, benefits, audience, buy_url, promotion, photos, updated_at) on public.products to authenticated;
grant insert (id, title, style, source_kind, project_id, product_id, slides, theme, caption, hashtags) on public.carousels to authenticated;
grant update (title, style, slides, theme, caption, hashtags, status, updated_at) on public.carousels to authenticated;
grant insert (id, product_id, name, goal, days, plan) on public.campaigns to authenticated;
grant update (name) on public.campaigns to authenticated;
grant all on public.products, public.carousels, public.campaigns to service_role;

-- ───────────── AI credits (per user per day) ─────────────
alter table public.usage add column ai_day date, add column ai_used int not null default 0;

create function public.consume_ai_credit() returns int
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  lim constant int := 40;  -- change here to adjust the daily limit
  used int;
begin
  if uid is null then raise exception 'Inicia sesión'; end if;
  insert into usage (user_id) values (uid) on conflict do nothing;
  update usage set ai_used = case when ai_day = current_date then ai_used + 1 else 1 end, ai_day = current_date, updated_at = now()
    where user_id = uid and (ai_day is distinct from current_date or ai_used < lim)
    returning ai_used into used;
  if used is null then raise exception 'Llegaste al límite de generaciones de hoy. Vuelve mañana.'; end if;
  return lim - used;
end $$;
revoke all on function public.consume_ai_credit() from public, anon;
grant execute on function public.consume_ai_credit() to authenticated;

-- ───────────── media bucket (product and slide photos) ─────────────
insert into storage.buckets (id, name, public) values ('media', 'media', false) on conflict (id) do nothing;
create policy "own media read" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own media write" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
