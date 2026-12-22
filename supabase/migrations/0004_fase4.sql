-- SOCIALHAUS STUDIO · Fase 4: cuentas conectadas y publicación automática

-- ───────────── connected accounts ─────────────
create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('Instagram', 'TikTok', 'Facebook', 'YouTube', 'Pinterest')),
  external_id text not null,
  name text not null default '',
  handle text not null default '',
  avatar_url text,
  settings jsonb not null default '{}' check (pg_column_size(settings) < 20000),
  status text not null default 'conectada' check (status in ('conectada', 'reconectar', 'desconectada')),
  scopes text not null default '',
  expires_at timestamptz,
  last_error text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, platform)
);

-- tokens live apart, readable only by the server (service role); values arrive already encrypted
create table public.social_tokens (
  account_id uuid primary key references public.social_accounts (id) on delete cascade,
  access_token text not null check (access_token like 'v1:%'),
  refresh_token text check (refresh_token is null or refresh_token like 'v1:%'),
  updated_at timestamptz not null default now()
);

alter table public.social_accounts enable row level security;
alter table public.social_tokens enable row level security;
create policy "own rows" on public.social_accounts for select to authenticated using (user_id = auth.uid());
create policy "own settings" on public.social_accounts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select on public.social_accounts to authenticated;
grant update (settings, updated_at) on public.social_accounts to authenticated;
revoke all on public.social_tokens from anon, authenticated;
grant all on public.social_accounts, public.social_tokens to service_role;

create function public.save_social_account(
  p_platform text, p_external_id text, p_name text, p_handle text, p_avatar text,
  p_access text, p_refresh text, p_expires timestamptz, p_scopes text, p_settings jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  acc uuid;
begin
  if uid is null then raise exception 'Inicia sesión'; end if;
  if p_access not like 'v1:%' then raise exception 'Token no cifrado'; end if;
  insert into social_accounts (user_id, platform, external_id, name, handle, avatar_url, settings, status, scopes, expires_at, last_error, connected_at, updated_at)
  values (uid, p_platform, p_external_id, coalesce(p_name, ''), coalesce(p_handle, ''), p_avatar, coalesce(p_settings, '{}'), 'conectada', coalesce(p_scopes, ''), p_expires, null, now(), now())
  on conflict (user_id, platform) do update set
    external_id = excluded.external_id, name = excluded.name, handle = excluded.handle, avatar_url = excluded.avatar_url,
    settings = social_accounts.settings || excluded.settings
      || case when social_accounts.settings ? 'board_id' then jsonb_build_object('board_id', social_accounts.settings->'board_id') else '{}'::jsonb end,
    status = 'conectada', scopes = excluded.scopes,
    expires_at = excluded.expires_at, last_error = null, connected_at = now(), updated_at = now()
  returning id into acc;
  insert into social_tokens (account_id, access_token, refresh_token, updated_at) values (acc, p_access, p_refresh, now())
  on conflict (account_id) do update set access_token = excluded.access_token, refresh_token = coalesce(excluded.refresh_token, social_tokens.refresh_token), updated_at = now();
  return acc;
end $$;

create function public.disconnect_social_account(p_platform text) returns void
language plpgsql security definer set search_path = public as $$
declare acc uuid;
begin
  select id into acc from social_accounts where user_id = auth.uid() and platform = p_platform;
  if acc is null then raise exception 'Cuenta no encontrada'; end if;
  delete from social_tokens where account_id = acc;
  update social_accounts set status = 'desconectada', updated_at = now() where id = acc;
end $$;

-- the web server reads its own user's token (still encrypted) to query live data such as TikTok creator info
create function public.my_social_token(p_platform text)
returns table (access_token text, refresh_token text, expires_at timestamptz, external_id text, name text, handle text, avatar_url text, settings jsonb, scopes text)
language sql stable security definer set search_path = public as $$
  select t.access_token, t.refresh_token, a.expires_at, a.external_id, a.name, a.handle, a.avatar_url, a.settings, a.scopes
  from social_accounts a join social_tokens t on t.account_id = a.id
  where a.user_id = auth.uid() and a.platform = p_platform and a.status = 'conectada';
$$;
revoke all on function public.my_social_token(text) from public, anon;
grant execute on function public.my_social_token(text) to authenticated;

-- ───────────── posts: consent, media and per-platform options ─────────────
alter table public.posts
  add column publish_consent_at timestamptz,
  add column platform_options jsonb not null default '{}' check (pg_column_size(platform_options) < 10000),
  add column media jsonb not null default '[]' check (jsonb_typeof(media) = 'array' and jsonb_array_length(media) <= 10),
  add column consent_snapshot jsonb,
  add constraint consent_only_when_scheduled check (publish_consent_at is null or status in ('programada', 'publicada'));

create function public.posts_consent() returns trigger language plpgsql as $$
declare m jsonb;
begin
  for m in select * from jsonb_array_elements(new.media) loop
    if (m->>'path') is null or (m->>'path') not like new.user_id::text || '/%' or (m->>'path') like '%..%' or (m->>'kind') not in ('image', 'video') then
      raise exception 'Archivo no válido';
    end if;
  end loop;
  if new.status not in ('programada', 'publicada') then
    new.publish_consent_at := null;
  elsif tg_op = 'UPDATE' and new.publish_consent_at is not distinct from old.publish_consent_at
    and (new.title, new.platforms, new.format, new.caption, new.hashtags, new.media, new.platform_options)
        is distinct from (old.title, old.platforms, old.format, old.caption, old.hashtags, old.media, old.platform_options) then
    -- what was authorized changed: ask again
    new.publish_consent_at := null;
  end if;
  -- remember exactly which video / carousel images were authorized; the worker refuses anything newer
  if new.publish_consent_at is null then
    new.consent_snapshot := null;
  elsif tg_op = 'INSERT' or new.publish_consent_at is distinct from old.publish_consent_at then
    new.consent_snapshot := jsonb_build_object(
      'output_file', (select o.file_path from public.outputs o where o.id = new.output_id and o.user_id = new.user_id),
      'carousel_exported_at', (select c.exported_at from public.carousels c where c.id = new.carousel_id and c.user_id = new.user_id)
    );
  end if;
  return new;
end $$;
create trigger posts_consent before insert or update on public.posts for each row execute function public.posts_consent();

grant insert (publish_consent_at, platform_options, media) on public.posts to authenticated;
grant update (publish_consent_at, platform_options, media) on public.posts to authenticated;

-- carousels exported to images for publishing
alter table public.carousels add column export_paths text[] not null default '{}' check (cardinality(export_paths) <= 10), add column exported_at timestamptz;
create function public.carousel_exports() returns trigger language plpgsql as $$
declare p text;
begin
  foreach p in array new.export_paths loop
    if p not like new.user_id::text || '/%' or p like '%..%' then raise exception 'Ruta no válida'; end if;
  end loop;
  return new;
end $$;
create trigger carousel_exports before insert or update on public.carousels for each row execute function public.carousel_exports();
grant update (export_paths, exported_at) on public.carousels to authenticated;

-- ───────────── publications (one row per post and platform) ─────────────
create table public.publications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  platform text not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'publicando', 'publicada', 'error', 'omitida')),
  external_id text,
  permalink text,
  error text,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  started_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (post_id, platform)
);
create index on public.publications (status, next_attempt_at);
create index on public.publications (user_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('publicada', 'error', 'aviso')),
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

alter table public.publications enable row level security;
alter table public.notifications enable row level security;
create policy "own rows" on public.publications for select to authenticated using (user_id = auth.uid());
create policy "own rows" on public.notifications for select to authenticated using (user_id = auth.uid());
grant select on public.publications, public.notifications to authenticated;
grant all on public.publications, public.notifications to service_role;

create function public.publish_now(p uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update posts set scheduled_at = now(), updated_at = now()
  where id = p and user_id = auth.uid() and status = 'programada' and publish_consent_at is not null;
  if not found then raise exception 'Para publicar ahora, la publicación tiene que estar programada y autorizada.'; end if;
end $$;

create function public.retry_publication(p uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update publications pu set status = 'pendiente', attempts = 0, error = null, started_at = null,
    next_attempt_at = greatest(now(), coalesce((select po.scheduled_at from posts po where po.id = pu.post_id), now()))
  where pu.id = p and pu.user_id = auth.uid() and pu.status = 'error';
  if not found then raise exception 'Publicación no encontrada'; end if;
end $$;

create function public.mark_notifications_read() returns void
language sql security definer set search_path = public as $$
  update notifications set read_at = now() where user_id = auth.uid() and read_at is null;
$$;

-- worker side (service role only)
create function public.enqueue_due_publications() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into publications (user_id, post_id, platform)
  select p.user_id, p.id, pl
  from posts p, unnest(p.platforms) pl
  where p.status = 'programada' and p.publish_consent_at is not null and p.scheduled_at <= now()
  on conflict (post_id, platform) do update
    set status = 'pendiente', attempts = 0, error = null, next_attempt_at = now(), started_at = null
    where publications.status = 'omitida';
  get diagnostics n = row_count;
  return n;
end $$;

create function public.claim_publication() returns public.publications
language plpgsql security definer set search_path = public as $$
declare r publications;
begin
  update publications set status = 'publicando', started_at = now(), attempts = attempts + 1
  where id = (select id from publications where status = 'pendiente' and next_attempt_at <= now() order by next_attempt_at for update skip locked limit 1)
  returning * into r;
  return r;
end $$;

create function public.reap_publications() returns setof public.publications
language sql security definer set search_path = public as $$
  update publications set status = 'error', error = 'La publicación quedó a medias. Revisa en la red si se publicó antes de reintentar.'
  where status = 'publicando' and started_at < now() - interval '30 minutes'
  returning *;
$$;

revoke all on function public.enqueue_due_publications(), public.claim_publication(), public.reap_publications() from public, anon, authenticated;
grant execute on function public.enqueue_due_publications(), public.claim_publication(), public.reap_publications() to service_role;
revoke all on function public.save_social_account(text, text, text, text, text, text, text, timestamptz, text, jsonb), public.disconnect_social_account(text),
  public.publish_now(uuid), public.retry_publication(uuid), public.mark_notifications_read() from public, anon;
grant execute on function public.save_social_account(text, text, text, text, text, text, text, timestamptz, text, jsonb), public.disconnect_social_account(text),
  public.publish_now(uuid), public.retry_publication(uuid), public.mark_notifications_read() to authenticated;

-- ───────────── storage for post media (videos and images) ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', false, 1073741824, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy "own post-media read" on storage.objects for select to authenticated
  using (bucket_id = 'post-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own post-media write" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own post-media update" on storage.objects for update to authenticated
  using (bucket_id = 'post-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own post-media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'post-media' and (storage.foldername(name))[1] = auth.uid()::text);

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.publications, public.notifications;
  end if;
end $$;
