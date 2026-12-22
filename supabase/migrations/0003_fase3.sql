-- SOCIALHAUS STUDIO · Fase 3: calendario editorial

create table public.calendar_settings (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  timezone text not null default 'America/Santo_Domingo',
  slots jsonb not null default '{"Instagram":["12:00","19:00"],"TikTok":["13:00","20:00"],"Facebook":["12:00","18:00"],"YouTube":["17:00"],"Pinterest":["21:00"]}'
    check (jsonb_typeof(slots) = 'object' and pg_column_size(slots) < 4000),
  max_per_day int not null default 2 check (max_per_day between 1 and 10),
  updated_at timestamptz not null default now()
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  platforms text[] not null check (cardinality(platforms) between 1 and 5 and platforms <@ array['Instagram', 'TikTok', 'Facebook', 'YouTube', 'Pinterest']),
  format text not null check (format in ('reel', 'short', 'carrusel', 'historia', 'post', 'live')),
  status text not null default 'borrador' check (status in ('borrador', 'en_edicion', 'pendiente_aprobacion', 'aprobada', 'programada', 'publicada')),
  type text check (type is null or type in ('educativo', 'conexion', 'venta')),
  scheduled_at timestamptz,
  published_at timestamptz,
  caption text not null default '' check (length(caption) <= 2200),
  hashtags text[] not null default '{}' check (cardinality(hashtags) <= 30),
  notes text not null default '' check (length(notes) <= 5000),
  output_id uuid references public.outputs (id) on delete set null,
  carousel_id uuid references public.carousels (id) on delete set null,
  campaign_id uuid references public.campaigns (id) on delete set null,
  campaign_day int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'programada' or scheduled_at is not null),
  check (status <> 'publicada' or published_at is not null),
  check (format <> 'historia' or platforms <@ array['Instagram', 'Facebook'])
);
create index on public.posts (user_id, scheduled_at);
create index on public.posts (status, scheduled_at) where status = 'programada';
create unique index posts_one_per_output on public.posts (output_id) where output_id is not null;
create unique index posts_one_per_carousel on public.posts (carousel_id) where carousel_id is not null;

create function public.check_post() returns trigger language plpgsql as $$
begin
  if new.output_id is not null and not exists (select 1 from public.outputs x where x.id = new.output_id and x.user_id = new.user_id) then
    raise exception 'Video no encontrado';
  end if;
  if new.carousel_id is not null and not exists (select 1 from public.carousels x where x.id = new.carousel_id and x.user_id = new.user_id) then
    raise exception 'Carrusel no encontrado';
  end if;
  if new.campaign_id is not null and not exists (select 1 from public.campaigns x where x.id = new.campaign_id and x.user_id = new.user_id) then
    raise exception 'Campaña no encontrada';
  end if;
  if new.status = 'programada' and (tg_op = 'INSERT' or old.status not in ('aprobada', 'programada')) then
    raise exception 'La publicación tiene que estar aprobada antes de programarla.';
  end if;
  return new;
end $$;
create trigger posts_check before insert or update on public.posts for each row execute function public.check_post();

create function public.check_calendar_settings() returns trigger language plpgsql as $$
begin
  perform now() at time zone new.timezone;  -- raises on an unknown zone
  return new;
exception when others then
  raise exception 'Zona horaria no válida';
end $$;
create trigger calendar_settings_check before insert or update on public.calendar_settings for each row execute function public.check_calendar_settings();

alter table public.posts enable row level security;
alter table public.calendar_settings enable row level security;
create policy "own rows" on public.posts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.calendar_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, delete on public.posts, public.calendar_settings to authenticated;
grant insert (id, title, platforms, format, status, type, scheduled_at, published_at, caption, hashtags, notes, output_id, carousel_id, campaign_id, campaign_day) on public.posts to authenticated;
grant update (title, platforms, format, status, type, scheduled_at, published_at, caption, hashtags, notes, updated_at) on public.posts to authenticated;
grant insert (timezone, slots, max_per_day) on public.calendar_settings to authenticated;
grant update (timezone, slots, max_per_day, updated_at) on public.calendar_settings to authenticated;
grant all on public.posts, public.calendar_settings to service_role;
