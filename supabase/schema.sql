-- Flash Cloud Supabase Schema, Row-Level Security, Realtime & Storage Setup
-- Run this entire script once in Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

-- 1. Tables
create table if not exists public.user_profiles (
  uid uuid primary key references auth.users(id) on delete cascade,
  username text not null check (char_length(username) between 1 and 60),
  username_key text not null unique check (char_length(username_key) between 1 and 128),
  email text not null check (char_length(email) between 3 and 120),
  phone text not null default '' check (char_length(phone) <= 30),
  photo_url text not null default '' check (char_length(photo_url) <= 500),
  locker_pin_hash text not null default '' check (char_length(locker_pin_hash) <= 128),
  locker_pin_salt text not null default '' check (char_length(locker_pin_salt) <= 64),
  is_banned boolean not null default false,
  banned_at text not null default '' check (char_length(banned_at) <= 40),
  is_sub_admin boolean not null default false,
  sub_admin_granted_at text not null default '' check (char_length(sub_admin_granted_at) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.username_claims (
  username_key text primary key check (char_length(username_key) between 1 and 128),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.folders (
  id text primary key check (char_length(id) between 1 and 128),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  parent_id text not null default '' check (char_length(parent_id) <= 128),
  is_favorite boolean not null default false,
  is_trashed boolean not null default false,
  trashed_at text not null default '' check (char_length(trashed_at) <= 40),
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.files (
  id text primary key check (char_length(id) between 1 and 128),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  folder_id text not null default '' check (char_length(folder_id) <= 128),
  mime_type text not null default 'application/octet-stream' check (char_length(mime_type) between 1 and 120),
  category text not null default 'other' check (category in ('image', 'video', 'audio', 'document', 'other')),
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  storage_key text not null check (char_length(storage_key) between 1 and 300),
  preview_url text check (preview_url is null or char_length(preview_url) <= 240000),
  is_favorite boolean not null default false,
  is_trashed boolean not null default false,
  trashed_at text not null default '' check (char_length(trashed_at) <= 40),
  user_deleted boolean not null default false,
  user_deleted_at text not null default '' check (char_length(user_deleted_at) <= 40),
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_settings (
  id text primary key check (char_length(id) between 1 and 64),
  unlock_pin_hash text not null default '' check (char_length(unlock_pin_hash) <= 128),
  unlock_pin_salt text not null default '' check (char_length(unlock_pin_salt) <= 64),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

do $$
begin
  alter table public.files add column if not exists user_deleted boolean not null default false;
  alter table public.files add column if not exists user_deleted_at text not null default '';
  alter table public.user_profiles add column if not exists is_sub_admin boolean not null default false;
  alter table public.user_profiles add column if not exists sub_admin_granted_at text not null default '';
exception
  when others then
    raise notice 'Skipped incremental column migration: %', sqlerrm;
end $$;

create index if not exists idx_username_claims_owner_id on public.username_claims(owner_id);
create index if not exists idx_folders_owner_id on public.folders(owner_id);
create index if not exists idx_files_owner_id on public.files(owner_id);
create index if not exists idx_files_user_deleted on public.files(owner_id, user_deleted);

-- 2. Security Helper Functions
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'mail.hunterflash@gmail.com'
    and (
      coalesce((auth.jwt() -> 'user_metadata' ->> 'email_verified')::boolean, false)
      or coalesce((auth.jwt() -> 'app_metadata' ->> 'provider') = 'google', false)
      or exists (
        select 1
        from auth.users u
        where u.id = auth.uid()
          and u.email_confirmed_at is not null
          and lower(coalesce(u.email, '')) = 'mail.hunterflash@gmail.com'
      )
    );
$$;

create or replace function public.is_developer_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin()
    or exists (
      select 1
      from public.user_profiles p
      where p.uid = auth.uid()
        and p.is_sub_admin = true
        and coalesce(p.is_banned, false) = false
    );
$$;

create or replace function public.is_caller_banned()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_profiles
    where uid = auth.uid()
      and is_banned = true
  );
$$;

create or replace function public.protect_user_profile_ban_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    if not public.is_super_admin() then
      new.is_banned := false;
      new.banned_at := '';
      new.is_sub_admin := false;
      new.sub_admin_granted_at := '';
    else
      new.is_banned := false;
      new.banned_at := '';
      new.is_sub_admin := coalesce(new.is_sub_admin, false);
      new.sub_admin_granted_at := coalesce(new.sub_admin_granted_at, '');
    end if;
    return new;
  end if;

  if TG_OP = 'UPDATE' then
    if not public.is_developer_admin() then
      if new.is_banned is distinct from old.is_banned
         or new.banned_at is distinct from old.banned_at
         or new.is_sub_admin is distinct from old.is_sub_admin
         or new.sub_admin_granted_at is distinct from old.sub_admin_granted_at then
        raise exception 'Only an administrator can modify account moderation or role status.';
      end if;
      return new;
    end if;

    if not public.is_super_admin() then
      if new.is_sub_admin is distinct from old.is_sub_admin
         or new.sub_admin_granted_at is distinct from old.sub_admin_granted_at then
        raise exception 'Only the Super Admin can assign or revoke Sub-Admin roles.';
      end if;
      if (new.is_banned is distinct from old.is_banned or new.banned_at is distinct from old.banned_at)
         and (coalesce(old.is_sub_admin, false) = true or lower(coalesce(old.email, '')) = 'mail.hunterflash@gmail.com') then
        raise exception 'Sub-Admins cannot ban or unban admin accounts.';
      end if;
    elsif lower(coalesce(old.email, '')) = 'mail.hunterflash@gmail.com' and coalesce(new.is_banned, false) = true then
      raise exception 'The Super Admin account cannot be banned.';
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_user_profile_ban_fields on public.user_profiles;
create trigger trg_protect_user_profile_ban_fields
before insert or update on public.user_profiles
for each row execute function public.protect_user_profile_ban_fields();

-- 3. Enable Row-Level Security & Clear Any Conflicting Policies
alter table public.user_profiles enable row level security;
alter table public.username_claims enable row level security;
alter table public.folders enable row level security;
alter table public.files enable row level security;
alter table public.admin_settings enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('user_profiles', 'username_claims', 'folders', 'files', 'admin_settings')
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

-- user_profiles policies
drop policy if exists "user_profiles_select" on public.user_profiles;
create policy "user_profiles_select" on public.user_profiles
for select to authenticated
using (auth.uid() = uid or public.is_developer_admin());

drop policy if exists "user_profiles_insert" on public.user_profiles;
create policy "user_profiles_insert" on public.user_profiles
for insert to authenticated
with check (
  auth.uid() = uid
  and coalesce(is_banned, false) = false
  and coalesce(banned_at, '') = ''
  and coalesce(is_sub_admin, false) = false
  and coalesce(sub_admin_granted_at, '') = ''
);

drop policy if exists "user_profiles_update" on public.user_profiles;
create policy "user_profiles_update" on public.user_profiles
for update to authenticated
using ((auth.uid() = uid and not public.is_caller_banned()) or public.is_developer_admin())
with check ((auth.uid() = uid and not public.is_caller_banned()) or public.is_developer_admin());

-- admin_settings policies (Admin select only; Super Admin write only)
drop policy if exists "admin_settings_select" on public.admin_settings;
create policy "admin_settings_select" on public.admin_settings
for select to authenticated
using (public.is_developer_admin());

drop policy if exists "admin_settings_insert" on public.admin_settings;
create policy "admin_settings_insert" on public.admin_settings
for insert to authenticated
with check (public.is_super_admin());

drop policy if exists "admin_settings_update" on public.admin_settings;
create policy "admin_settings_update" on public.admin_settings
for update to authenticated
using (public.is_super_admin())
with check (public.is_super_admin());

-- username_claims policies (zero PII: maps normalized hash key -> owner uuid)
drop policy if exists "username_claims_select" on public.username_claims;
create policy "username_claims_select" on public.username_claims
for select to authenticated
using (true);

drop policy if exists "username_claims_insert" on public.username_claims;
create policy "username_claims_insert" on public.username_claims
for insert to authenticated
with check (auth.uid() = owner_id and not public.is_caller_banned());

drop policy if exists "username_claims_update" on public.username_claims;
create policy "username_claims_update" on public.username_claims
for update to authenticated
using (auth.uid() = owner_id and not public.is_caller_banned())
with check (auth.uid() = owner_id and not public.is_caller_banned());

drop policy if exists "username_claims_delete" on public.username_claims;
create policy "username_claims_delete" on public.username_claims
for delete to authenticated
using (auth.uid() = owner_id and not public.is_caller_banned());

-- folders policies
drop policy if exists "folders_select" on public.folders;
create policy "folders_select" on public.folders
for select to authenticated
using (auth.uid() = owner_id or public.is_developer_admin());

drop policy if exists "folders_insert" on public.folders;
create policy "folders_insert" on public.folders
for insert to authenticated
with check ((auth.uid() = owner_id and not public.is_caller_banned()) or public.is_developer_admin());

drop policy if exists "folders_update" on public.folders;
create policy "folders_update" on public.folders
for update to authenticated
using (auth.uid() = owner_id and not public.is_caller_banned())
with check (auth.uid() = owner_id and not public.is_caller_banned());

drop policy if exists "folders_delete" on public.folders;
create policy "folders_delete" on public.folders
for delete to authenticated
using ((auth.uid() = owner_id and not public.is_caller_banned()) or public.is_developer_admin());

-- files policies
drop policy if exists "files_select" on public.files;
create policy "files_select" on public.files
for select to authenticated
using ((auth.uid() = owner_id and coalesce(user_deleted, false) = false) or public.is_developer_admin());

drop policy if exists "files_insert" on public.files;
create policy "files_insert" on public.files
for insert to authenticated
with check (auth.uid() = owner_id and not public.is_caller_banned());

drop policy if exists "files_update" on public.files;
create policy "files_update" on public.files
for update to authenticated
using ((auth.uid() = owner_id and not public.is_caller_banned() and coalesce(user_deleted, false) = false) or public.is_developer_admin())
with check ((auth.uid() = owner_id and not public.is_caller_banned()) or public.is_developer_admin());

drop policy if exists "files_delete" on public.files;
create policy "files_delete" on public.files
for delete to authenticated
using (public.is_developer_admin());

-- 4. Private Storage Bucket (50 MB max file size) + Storage RLS
do $$
begin
  insert into storage.buckets (id, name, public, file_size_limit)
  values ('flashcloud-files', 'flashcloud-files', false, 52428800)
  on conflict (id) do update
  set public = false,
      file_size_limit = 52428800;
exception
  when others then
    raise notice 'Skipped storage.buckets upsert: %', sqlerrm;
end $$;

do $$
begin
  drop policy if exists "flashcloud_storage_select" on storage.objects;
  create policy "flashcloud_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'flashcloud-files'
    and (
      auth.uid()::text = (storage.foldername(name))[1]
      or public.is_developer_admin()
    )
  );

  drop policy if exists "flashcloud_storage_insert" on storage.objects;
  create policy "flashcloud_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'flashcloud-files'
    and auth.uid()::text = (storage.foldername(name))[1]
    and not public.is_caller_banned()
  );

  drop policy if exists "flashcloud_storage_update" on storage.objects;
  create policy "flashcloud_storage_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'flashcloud-files'
    and auth.uid()::text = (storage.foldername(name))[1]
    and not public.is_caller_banned()
  )
  with check (
    bucket_id = 'flashcloud-files'
    and auth.uid()::text = (storage.foldername(name))[1]
    and not public.is_caller_banned()
  );

  drop policy if exists "flashcloud_storage_delete" on storage.objects;
  create policy "flashcloud_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'flashcloud-files'
    and public.is_developer_admin()
  );
exception
  when insufficient_privilege then
    raise notice 'Skipped storage.objects policy creation due to table ownership; configure Storage policies in Supabase Storage UI if needed.';
end $$;

-- 5. Enable Realtime Sync for Live Workspace & Ban Enforcement
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_profiles'
  ) then
    alter publication supabase_realtime add table public.user_profiles;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'folders'
  ) then
    alter publication supabase_realtime add table public.folders;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'files'
  ) then
    alter publication supabase_realtime add table public.files;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'admin_settings'
  ) then
    alter publication supabase_realtime add table public.admin_settings;
  end if;
exception
  when others then
    raise notice 'Realtime publication notice: %', sqlerrm;
end $$;

-- 6. Ensure Authenticated Role Grants
do $$
begin
  grant usage on schema public to authenticated;
  grant select, insert, update on public.user_profiles to authenticated;
  grant select, insert, update, delete on public.username_claims to authenticated;
  grant select, insert, update, delete on public.folders to authenticated;
  grant select, insert, update, delete on public.files to authenticated;
  grant select, insert, update on public.admin_settings to authenticated;
exception
  when others then
    raise notice 'Grant notice: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';


