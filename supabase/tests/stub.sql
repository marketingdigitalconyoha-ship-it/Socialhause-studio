-- Like Supabase: pgcrypto lives in the "extensions" schema, which security-definer functions pinned to public cannot see
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
alter database t set search_path to "$user", public, extensions;
-- Minimal stand-ins for what Supabase provides, used only by scripts/test-rls.sh
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema auth, storage, public to anon, authenticated, service_role;
grant select on storage.buckets to authenticated;
grant all on storage.objects to authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
