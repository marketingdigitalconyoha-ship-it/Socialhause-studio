-- SOCIALHAUS STUDIO · Fase 1
-- Every user-owned row carries user_id and is only visible to its owner (RLS).
-- The admin reads usage metadata through admin_usage(), never content.

create extension if not exists pgcrypto;

-- ───────────── profiles ─────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.usage (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- ───────────── brand kit ─────────────
create table public.brand_kits (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  primary_color text not null default '#e6007e' check (primary_color ~* '^#[0-9a-f]{6}$'),
  text_color text not null default '#ffffff' check (text_color ~* '^#[0-9a-f]{6}$'),
  font text not null default 'Montserrat',
  logo_path text,
  handle text not null default '',
  tone text not null default '',
  audience text not null default '',
  updated_at timestamptz not null default now()
);

-- ───────────── projects & sources ─────────────
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null default 'Proyecto sin nombre',
  status text not null default 'borrador' check (status in ('borrador', 'procesando', 'listo', 'error')),
  error text,
  music_track_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.projects (user_id, created_at desc);

create table public.source_videos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  idx int not null check (idx between 0 and 5),
  path text not null,
  filename text not null,
  duration numeric not null check (duration > 0 and duration <= 600),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 1073741824),
  uploaded boolean not null default false,
  transcript jsonb,
  created_at timestamptz not null default now(),
  unique (project_id, idx)
);

-- ───────────── outputs ─────────────
create table public.outputs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  approach int not null check (approach between 1 and 6),
  version int not null default 1,
  status text not null default 'generando' check (status in ('generando', 'listo', 'aprobado', 'descartado', 'error')),
  plan jsonb,
  words jsonb,
  file_path text,
  thumb_path text,
  duration numeric,
  error text,
  updated_at timestamptz not null default now(),
  unique (project_id, approach)
);

-- ───────────── jobs ─────────────
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  output_id uuid references public.outputs (id) on delete cascade,
  kind text not null check (kind in ('process_project', 'render_output')),
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'error')),
  progress int not null default 0 check (progress between 0 and 100),
  step text not null default 'En cola',
  error text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index on public.jobs (status, created_at);

-- ───────────── music & usage ─────────────
create table public.music_tracks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null,
  path text not null,
  rights_confirmed boolean not null check (rights_confirmed),
  created_at timestamptz not null default now()
);
alter table public.projects add foreign key (music_track_id) references public.music_tracks (id) on delete set null;

create table public.usage (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  minutes_processed numeric not null default 0,
  bytes_stored bigint not null default 0,
  projects_processed int not null default 0,
  updated_at timestamptz not null default now()
);

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────── row level security ─────────────
alter table public.profiles enable row level security;
alter table public.brand_kits enable row level security;
alter table public.projects enable row level security;
alter table public.source_videos enable row level security;
alter table public.outputs enable row level security;
alter table public.jobs enable row level security;
alter table public.music_tracks enable row level security;
alter table public.usage enable row level security;

create policy "own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "own usage" on public.usage for select to authenticated using (user_id = auth.uid());
create policy "own jobs" on public.jobs for select to authenticated using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['brand_kits', 'projects', 'source_videos', 'outputs', 'music_tracks'] loop
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- children must belong to a project of the same user
create function public.check_project_owner() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.projects p where p.id = new.project_id and p.user_id = new.user_id) then
    raise exception 'Proyecto no encontrado';
  end if;
  return new;
end $$;
create trigger source_owner before insert or update on public.source_videos for each row execute function public.check_project_owner();
create trigger output_owner before insert or update on public.outputs for each row execute function public.check_project_owner();

grant select on public.profiles, public.usage, public.jobs to authenticated;
grant select, insert, update, delete on public.brand_kits, public.projects, public.source_videos, public.outputs, public.music_tracks to authenticated;
grant all on all tables in schema public to service_role;

-- ───────────── functions ─────────────
create function public.start_project(p uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n int;
  pending int;
  job uuid;
begin
  if not exists (select 1 from projects where id = p and user_id = uid) then
    raise exception 'Proyecto no encontrado';
  end if;
  if exists (select 1 from projects where user_id = uid and status = 'procesando' and id <> p) then
    raise exception 'Ya tienes un proyecto en proceso. Espera a que termine.';
  end if;
  select count(*), count(*) filter (where not uploaded) into n, pending from source_videos where project_id = p;
  if n < 1 or n > 6 then raise exception 'El proyecto necesita entre 1 y 6 videos.'; end if;
  if pending > 0 then raise exception 'Todavía hay videos subiéndose.'; end if;
  update projects set status = 'procesando', error = null, updated_at = now() where id = p;
  delete from outputs where project_id = p;
  insert into jobs (user_id, project_id, kind, step) values (uid, p, 'process_project', 'En cola') returning id into job;
  return job;
end $$;

create function public.request_render(o uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  out_row outputs;
  job uuid;
begin
  select * into out_row from outputs where id = o and user_id = uid;
  if out_row.id is null then raise exception 'Video no encontrado'; end if;
  if out_row.status = 'generando' then raise exception 'Este video ya se está generando.'; end if;
  update outputs set status = 'generando', error = null, updated_at = now() where id = o;
  insert into jobs (user_id, project_id, output_id, kind, step) values (uid, out_row.project_id, o, 'render_output', 'En cola') returning id into job;
  return job;
end $$;

create function public.claim_job() returns public.jobs
language plpgsql security definer set search_path = public as $$
declare j jobs;
begin
  select * into j from jobs where status = 'queued' order by created_at for update skip locked limit 1;
  if j.id is null then return null; end if;
  update jobs set status = 'running', started_at = now(), step = 'Empezando' where id = j.id returning * into j;
  return j;
end $$;

create function public.admin_usage()
returns table (user_id uuid, email text, joined timestamptz, projects int, minutes_processed numeric, bytes_stored bigint, last_job_status text, last_job_error text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Solo administradoras'; end if;
  return query
    select p.id, u.email::text, p.created_at,
      (select count(*)::int from projects x where x.user_id = p.id),
      coalesce(us.minutes_processed, 0), coalesce(us.bytes_stored, 0),
      (select j.status from jobs j where j.user_id = p.id order by j.created_at desc limit 1),
      (select j.error from jobs j where j.user_id = p.id order by j.created_at desc limit 1)
    from profiles p join auth.users u on u.id = p.id left join usage us on us.user_id = p.id
    order by p.created_at desc;
end $$;

create function public.add_usage(uid uuid, minutes numeric, bytes bigint) returns void
language sql security definer set search_path = public as $$
  insert into usage (user_id, minutes_processed, bytes_stored, projects_processed)
  values (uid, minutes, bytes, 1)
  on conflict (user_id) do update set
    minutes_processed = usage.minutes_processed + excluded.minutes_processed,
    bytes_stored = usage.bytes_stored + excluded.bytes_stored,
    projects_processed = usage.projects_processed + 1,
    updated_at = now();
$$;

revoke all on function public.claim_job(), public.add_usage(uuid, numeric, bigint) from public, anon, authenticated;
grant execute on function public.claim_job(), public.add_usage(uuid, numeric, bigint) to service_role;
revoke all on function public.start_project(uuid), public.request_render(uuid), public.admin_usage() from public, anon;
grant execute on function public.start_project(uuid), public.request_render(uuid), public.admin_usage(), public.is_admin() to authenticated;

-- ───────────── storage ─────────────
insert into storage.buckets (id, name, public) values
  ('sources', 'sources', false), ('outputs', 'outputs', false), ('brand', 'brand', false), ('music', 'music', false)
on conflict (id) do nothing;

create policy "own folder read" on storage.objects for select to authenticated
  using (bucket_id in ('sources', 'outputs', 'brand', 'music') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own folder write" on storage.objects for insert to authenticated
  with check (bucket_id in ('sources', 'brand', 'music') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own folder update" on storage.objects for update to authenticated
  using (bucket_id in ('sources', 'brand', 'music') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own folder delete" on storage.objects for delete to authenticated
  using (bucket_id in ('sources', 'outputs', 'brand', 'music') and (storage.foldername(name))[1] = auth.uid()::text);

-- ───────────── realtime (progress on screen) ─────────────
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.jobs, public.outputs, public.projects;
  end if;
end $$;
