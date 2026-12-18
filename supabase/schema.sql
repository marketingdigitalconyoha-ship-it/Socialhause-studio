-- SOCIALHAUS STUDIO: pega todo esto en Supabase → SQL Editor → Run.

-- 1) Posts de la cola
create table if not exists public.posts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  title         text not null,
  platform      text not null check (platform in ('igr','igp','fb','tt','yt')),
  scheduled_at  timestamptz not null,
  pillar        text,
  caption       text default '',
  media_path    text,            -- ruta del video o foto en el bucket "media"
  media_type    text check (media_type in ('video','image')),
  cover_path    text,            -- portada (opcional)
  status        text not null default 'queued'
                check (status in ('queued','processing','published','failed','manual','done')),
  container_id  text,            -- contenedor de Instagram mientras procesa
  external_id   text,            -- id del post ya publicado
  error         text,
  attempts      int not null default 0,
  published_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists posts_due on public.posts (status, scheduled_at);

alter table public.posts enable row level security;
drop policy if exists "posts propios" on public.posts;
create policy "posts propios" on public.posts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 2) Conexiones a redes (los tokens solo los lee el servidor: sin políticas = nadie desde el navegador)
create table if not exists public.connections (
  user_id      uuid not null references auth.users(id) on delete cascade,
  platform     text not null check (platform in ('instagram','facebook')),
  account_id   text not null,     -- id de la cuenta de IG o de la página de FB
  account_name text,
  access_token text not null,
  expires_at   timestamptz,
  updated_at   timestamptz not null default now(),
  primary key (user_id, platform)
);
alter table public.connections enable row level security;

-- 3) Almacenamiento privado para videos y portadas
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;

drop policy if exists "media propia: leer" on storage.objects;
drop policy if exists "media propia: subir" on storage.objects;
drop policy if exists "media propia: borrar" on storage.objects;
create policy "media propia: leer" on storage.objects for select
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media propia: subir" on storage.objects for insert
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media propia: borrar" on storage.objects for delete
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
