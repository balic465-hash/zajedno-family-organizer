-- Zajedno MVP: shared household, shopping list, appointments and tasks.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 50),
  invite_code text not null unique,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table if not exists public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  quantity text check (quantity is null or char_length(quantity) <= 60),
  is_bought boolean not null default false,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  starts_on date not null,
  starts_at time,
  assigned_to uuid references public.profiles(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  due_on date,
  assigned_to uuid references public.profiles(id) on delete set null,
  is_done boolean not null default false,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shopping_items_household_idx on public.shopping_items(household_id, is_bought, created_at desc);
create index if not exists appointments_household_date_idx on public.appointments(household_id, starts_on, starts_at);
create index if not exists tasks_household_done_idx on public.tasks(household_id, is_done, due_on);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists shopping_items_set_updated_at on public.shopping_items;
create trigger shopping_items_set_updated_at before update on public.shopping_items
for each row execute function public.set_updated_at();

drop trigger if exists appointments_set_updated_at on public.appointments;
create trigger appointments_set_updated_at before update on public.appointments
for each row execute function public.set_updated_at();

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at before update on public.tasks
for each row execute function public.set_updated_at();

-- SECURITY DEFINER helpers avoid recursive membership-table policies.
create or replace function public.is_household_member(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.household_members hm
    where hm.household_id = target_household_id
      and hm.user_id = auth.uid()
  );
$$;

create or replace function public.create_household(p_name text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_household_id uuid;
  clean_name text := left(trim(coalesce(p_name, '')), 50);
  clean_display_name text := left(trim(coalesce(p_display_name, '')), 40);
  new_invite_code text;
begin
  if auth.uid() is null then raise exception 'Prijavi se prije kreiranja prostora.'; end if;
  if clean_name = '' or clean_display_name = '' then raise exception 'Unesi naziv porodice i svoje ime.'; end if;
  if exists (select 1 from public.household_members where user_id = auth.uid()) then
    raise exception 'Već si član jednog porodičnog prostora.';
  end if;

  insert into public.profiles (id, display_name)
  values (auth.uid(), clean_display_name)
  on conflict (id) do update set display_name = excluded.display_name;

  new_invite_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  insert into public.households (name, invite_code, owner_id)
  values (clean_name, new_invite_code, auth.uid())
  returning id into new_household_id;

  insert into public.household_members (household_id, user_id, role)
  values (new_household_id, auth.uid(), 'owner');

  return new_household_id;
end;
$$;

create or replace function public.join_household(p_invite_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_household_id uuid;
  clean_display_name text := left(trim(coalesce(p_display_name, '')), 40);
  clean_invite_code text := upper(regexp_replace(trim(coalesce(p_invite_code, '')), '[[:space:]]', '', 'g'));
begin
  if auth.uid() is null then raise exception 'Prijavi se prije pridruživanja.'; end if;
  if clean_display_name = '' or clean_invite_code = '' then raise exception 'Unesi svoje ime i pozivni kod.'; end if;

  select id into target_household_id
  from public.households
  where invite_code = clean_invite_code;

  if target_household_id is null then raise exception 'Pozivni kod nije prepoznat. Provjeri kod i pokušaj ponovo.'; end if;

  if exists (select 1 from public.household_members where user_id = auth.uid()) then
    if exists (select 1 from public.household_members where user_id = auth.uid() and household_id = target_household_id) then
      return target_household_id;
    end if;
    raise exception 'Ovaj račun je već povezan s drugim porodičnim prostorom.';
  end if;

  insert into public.profiles (id, display_name)
  values (auth.uid(), clean_display_name)
  on conflict (id) do update set display_name = excluded.display_name;

  insert into public.household_members (household_id, user_id, role)
  values (target_household_id, auth.uid(), 'member');

  return target_household_id;
end;
$$;

alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.shopping_items enable row level security;
alter table public.appointments enable row level security;
alter table public.tasks enable row level security;

drop policy if exists "profiles_read_self_or_household" on public.profiles;
create policy "profiles_read_self_or_household" on public.profiles
for select to authenticated
using (
  id = auth.uid()
  or exists (
    select 1 from public.household_members hm
    where hm.user_id = profiles.id
      and public.is_household_member(hm.household_id)
  )
);

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

drop policy if exists "households_read_members" on public.households;
create policy "households_read_members" on public.households
for select to authenticated
using (public.is_household_member(id));

drop policy if exists "members_read_household" on public.household_members;
create policy "members_read_household" on public.household_members
for select to authenticated
using (public.is_household_member(household_id));

drop policy if exists "shopping_members_manage" on public.shopping_items;
create policy "shopping_members_manage" on public.shopping_items
for all to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

drop policy if exists "appointments_members_manage" on public.appointments;
create policy "appointments_members_manage" on public.appointments
for all to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

drop policy if exists "tasks_members_manage" on public.tasks;
create policy "tasks_members_manage" on public.tasks
for all to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

revoke all on function public.is_household_member(uuid) from public;
revoke all on function public.create_household(text, text) from public;
revoke all on function public.join_household(text, text) from public;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;

grant select on public.profiles, public.households, public.household_members to authenticated;
grant insert, update, delete on public.shopping_items, public.appointments, public.tasks to authenticated;
grant select on public.shopping_items, public.appointments, public.tasks to authenticated;

-- Enable realtime for the shared records.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shopping_items') then
      alter publication supabase_realtime add table public.shopping_items;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'appointments') then
      alter publication supabase_realtime add table public.appointments;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks') then
      alter publication supabase_realtime add table public.tasks;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'household_members') then
      alter publication supabase_realtime add table public.household_members;
    end if;
  end if;
end $$;
