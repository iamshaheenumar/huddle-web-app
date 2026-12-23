-- ============================================================
-- Huddle Finance App — Supabase Schema
-- Run this in your Supabase SQL editor (Dashboard → SQL Editor)
-- ============================================================

-- Profiles (extends auth.users)
create table if not exists public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  display_name text not null,
  avatar_color text not null default '#3B6FF6',
  created_at timestamptz default now() not null
);

-- Groups (Home, Office, etc.)
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid references public.profiles(id) on delete cascade not null,
  created_at timestamptz default now() not null
);

-- Tracks which group's data the user currently sees. Added via alter table
-- (rather than inline on the profiles table above) because profiles is
-- created before groups and can't forward-reference it inline.
alter table public.profiles add column if not exists active_group_id uuid references public.groups(id) on delete set null;

-- Group members
create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz default now() not null,
  unique (group_id, user_id)
);

-- Budget categories: system-wide defaults (group_id null) plus custom
-- categories owned by a single group.
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  icon text not null,
  color text not null,
  bg_color text not null,
  is_default boolean not null default false
);

-- Added after the table already existed in some environments, so
-- "create table if not exists" above won't retroactively apply them.
alter table public.categories add column if not exists group_id uuid references public.groups(id) on delete cascade;
alter table public.categories add column if not exists created_by uuid references public.profiles(id) on delete set null default auth.uid();

-- Names are unique among defaults and within each group (case-insensitive),
-- so two groups can each have their own "Gym".
alter table public.categories drop constraint if exists categories_name_key;
create unique index if not exists categories_default_name_key on public.categories (lower(name)) where group_id is null;
create unique index if not exists categories_group_name_key on public.categories (group_id, lower(name)) where group_id is not null;

-- Monthly budgets (per group)
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade not null,
  month integer not null check (month between 1 and 12),
  year integer not null,
  total_amount numeric(12,2) not null default 0,
  created_at timestamptz default now() not null,
  unique (group_id, month, year)
);

-- Budget category allocations
create table if not exists public.budget_categories (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid references public.budgets(id) on delete cascade not null,
  category_id uuid references public.categories(id) on delete cascade not null,
  allocated_amount numeric(12,2) not null default 0,
  unique (budget_id, category_id)
);

-- Group invites (shareable join links)
create table if not exists public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade not null,
  code text not null unique,
  created_by uuid references public.profiles(id) not null,
  created_at timestamptz default now() not null,
  expires_at timestamptz,
  revoked boolean not null default false
);

-- Email invites sent via Supabase auth (tracks who was invited and whether
-- they've joined, so the invite page can list and resend them)
create table if not exists public.group_email_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade not null,
  email text not null,
  invited_by uuid references public.profiles(id) not null,
  created_at timestamptz default now() not null,
  last_sent_at timestamptz default now() not null,
  accepted_at timestamptz,
  unique (group_id, email)
);

-- Expenses
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade not null,
  category_id uuid references public.categories(id) not null,
  paid_by uuid references public.profiles(id) not null,
  amount numeric(12,2) not null check (amount > 0),
  note text,
  expense_date date not null,
  created_at timestamptz default now() not null
);

-- ============================================================
-- Row Level Security
-- ============================================================

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.categories enable row level security;
alter table public.budgets enable row level security;
alter table public.budget_categories enable row level security;
alter table public.expenses enable row level security;
alter table public.group_invites enable row level security;
alter table public.group_email_invites enable row level security;

-- Returns the current user's group ids. security definer so this lookup
-- bypasses RLS on group_members instead of re-triggering its own select
-- policy (which would otherwise recurse infinitely).
-- Must be defined before any policy that references it.
create or replace function public.user_group_ids()
returns setof uuid
language sql
security definer
set search_path = public
stable
as $$
  select group_id from public.group_members where user_id = auth.uid()
$$;

grant execute on function public.user_group_ids() to authenticated;

-- Returns group ids owned by the current user. security definer so the lookup
-- on groups bypasses groups_select (which itself queries group_members, causing
-- infinite recursion if called from a group_members policy without this guard).
create or replace function public.user_owned_group_ids()
returns setof uuid
language sql
security definer
set search_path = public
stable
as $$
  select id from public.groups where owner_id = auth.uid()
$$;

grant execute on function public.user_owned_group_ids() to authenticated;

-- Profiles: users can read/write their own profile
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select using (true);
drop policy if exists "profiles_insert" on public.profiles;
create policy "profiles_insert" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and (active_group_id is null or active_group_id in (select public.user_group_ids()))
  );

-- Groups: members of the group can read; owner can write
drop policy if exists "groups_select" on public.groups;
create policy "groups_select" on public.groups for select using (
  id in (select group_id from public.group_members where user_id = auth.uid())
);
drop policy if exists "groups_insert" on public.groups;
create policy "groups_insert" on public.groups for insert with check (auth.uid() = owner_id);
drop policy if exists "groups_update" on public.groups;
create policy "groups_update" on public.groups for update using (auth.uid() = owner_id);

-- Creates a group and adds the caller as its owner in one transaction.
-- security definer because, between the two inserts, the caller isn't a
-- group_members row yet, so reading the just-inserted group back would
-- otherwise violate groups_select (RETURNING is checked against it).
create or replace function public.create_group(group_name text)
returns table(id uuid, name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
begin
  insert into public.groups (name, owner_id) values (group_name, auth.uid())
  returning groups.id into v_group_id;

  insert into public.group_members (group_id, user_id, role)
  values (v_group_id, auth.uid(), 'owner');

  -- Qualify columns: the OUT params `id`/`name` from RETURNS TABLE would
  -- otherwise make bare `id` ambiguous.
  update public.profiles p set active_group_id = v_group_id where p.id = auth.uid();

  return query select g.id, g.name from public.groups g where g.id = v_group_id;
end;
$$;

grant execute on function public.create_group(text) to authenticated;

-- Atomically creates a profile and default group the instant a new auth
-- user is created, so every user has both from signup onward regardless
-- of which auth method created them. security definer is required because
-- this fires as part of an internal auth.users insert with no auth.uid()
-- context, so it must bypass RLS using the function owner's privileges.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
  v_avatar_color text;
  v_group_name text;
  v_group_id uuid;
  v_colors text[] := array['#3B6FF6','#2E9E6B','#E5683E','#8A5CF0','#1FA0A6','#E5A020'];
begin
  v_display_name := coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1), 'New member');
  v_avatar_color := v_colors[1 + floor(random() * array_length(v_colors, 1))::int];

  insert into public.profiles (id, display_name, avatar_color)
  values (new.id, v_display_name, v_avatar_color);

  -- Users created by an email invite join the inviter's group on accept,
  -- so don't give them a default group of their own.
  if coalesce(new.raw_user_meta_data, '{}'::jsonb) ? 'invite_code' then
    return new;
  end if;

  v_group_name := coalesce(new.raw_user_meta_data->>'group_name', 'Home');

  insert into public.groups (name, owner_id) values (v_group_name, new.id)
  returning id into v_group_id;

  insert into public.group_members (group_id, user_id, role) values (v_group_id, new.id, 'owner');

  update public.profiles p set active_group_id = v_group_id where p.id = new.id;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Group members: members of same group can read; owner can insert
drop policy if exists "group_members_select" on public.group_members;
create policy "group_members_select" on public.group_members for select using (
  group_id in (select public.user_group_ids())
);
drop policy if exists "group_members_insert" on public.group_members;
create policy "group_members_insert" on public.group_members for insert with check (
  group_id in (select id from public.groups where owner_id = auth.uid())
  or user_id = auth.uid()
);
drop policy if exists "group_members_delete" on public.group_members;
create policy "group_members_delete" on public.group_members for delete using (
  group_id in (select public.user_owned_group_ids())
  and role != 'owner'
);

-- Categories: defaults are readable by everyone; custom ones only by members
-- of the owning group. Any member can add a custom category to their group.
-- The defaults branch keeps the app's first-run default seeding working.
drop policy if exists "categories_select" on public.categories;
create policy "categories_select" on public.categories for select using (
  group_id is null or group_id in (select public.user_group_ids())
);
drop policy if exists "categories_insert" on public.categories;
create policy "categories_insert" on public.categories for insert with check (
  (group_id is null and is_default and auth.uid() is not null)
  or (group_id in (select public.user_group_ids()) and created_by = auth.uid() and not is_default)
);

-- Budgets: group members only
drop policy if exists "budgets_select" on public.budgets;
create policy "budgets_select" on public.budgets for select using (
  group_id in (select group_id from public.group_members where user_id = auth.uid())
);
drop policy if exists "budgets_insert" on public.budgets;
create policy "budgets_insert" on public.budgets for insert with check (
  group_id in (select group_id from public.group_members where user_id = auth.uid())
);
drop policy if exists "budgets_update" on public.budgets;
create policy "budgets_update" on public.budgets for update using (
  group_id in (select group_id from public.group_members where user_id = auth.uid())
);

-- Budget categories: same as budgets
drop policy if exists "budget_categories_select" on public.budget_categories;
create policy "budget_categories_select" on public.budget_categories for select using (
  budget_id in (
    select b.id from public.budgets b
    join public.group_members gm on gm.group_id = b.group_id
    where gm.user_id = auth.uid()
  )
);
drop policy if exists "budget_categories_insert" on public.budget_categories;
create policy "budget_categories_insert" on public.budget_categories for insert with check (
  budget_id in (
    select b.id from public.budgets b
    join public.group_members gm on gm.group_id = b.group_id
    where gm.user_id = auth.uid()
  )
);
drop policy if exists "budget_categories_delete" on public.budget_categories;
create policy "budget_categories_delete" on public.budget_categories for delete using (
  budget_id in (
    select b.id from public.budgets b
    join public.group_members gm on gm.group_id = b.group_id
    where gm.user_id = auth.uid()
  )
);

-- Expenses: group members only
drop policy if exists "expenses_select" on public.expenses;
create policy "expenses_select" on public.expenses for select using (
  group_id in (select group_id from public.group_members where user_id = auth.uid())
);
drop policy if exists "expenses_insert" on public.expenses;
-- Any member can log an expense on behalf of another member of the same group.
create policy "expenses_insert" on public.expenses for insert with check (
  group_id in (select public.user_group_ids())
  and exists (
    select 1 from public.group_members gm
    where gm.group_id = expenses.group_id and gm.user_id = expenses.paid_by
  )
);
drop policy if exists "expenses_delete" on public.expenses;
create policy "expenses_delete" on public.expenses for delete using (
  group_id in (select public.user_group_ids())
);

-- Group invites: members of the group can read/create/revoke
drop policy if exists "group_invites_select" on public.group_invites;
create policy "group_invites_select" on public.group_invites for select using (
  group_id in (select group_id from public.group_members where user_id = auth.uid())
);
drop policy if exists "group_invites_insert" on public.group_invites;
create policy "group_invites_insert" on public.group_invites for insert with check (
  group_id in (select group_id from public.group_members where user_id = auth.uid())
  and created_by = auth.uid()
);
drop policy if exists "group_invites_update" on public.group_invites;
create policy "group_invites_update" on public.group_invites for update using (
  group_id in (select group_id from public.group_members where user_id = auth.uid())
);

-- Email invites: members of the group can read/create/resend
drop policy if exists "group_email_invites_select" on public.group_email_invites;
create policy "group_email_invites_select" on public.group_email_invites for select using (
  group_id in (select public.user_group_ids())
);
drop policy if exists "group_email_invites_insert" on public.group_email_invites;
create policy "group_email_invites_insert" on public.group_email_invites for insert with check (
  group_id in (select public.user_group_ids())
  and invited_by = auth.uid()
);
drop policy if exists "group_email_invites_update" on public.group_email_invites;
create policy "group_email_invites_update" on public.group_email_invites for update using (
  group_id in (select public.user_group_ids())
);

-- Join a group via invite code. security definer is required because the
-- caller isn't a group member yet, so group_invites_select would otherwise
-- block them from reading the invite row to validate the code.
create or replace function public.join_group_by_code(invite_code text)
returns table(out_group_id uuid, out_group_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite record;
begin
  select * into v_invite from public.group_invites
   where code = invite_code and revoked = false and (expires_at is null or expires_at > now());

  if v_invite is null then
    raise exception 'Invalid or expired invite code';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (v_invite.group_id, auth.uid(), 'member')
  on conflict (group_id, user_id) do nothing;

  update public.group_email_invites e set accepted_at = now()
   where e.group_id = v_invite.group_id
     and e.email = lower((select u.email from auth.users u where u.id = auth.uid()))
     and e.accepted_at is null;

  update public.profiles set active_group_id = v_invite.group_id where id = auth.uid();

  return query select g.id, g.name from public.groups g where g.id = v_invite.group_id;
end;
$$;

grant execute on function public.join_group_by_code(text) to authenticated;

-- Returns public-safe invite details (group name, inviter, current members) so
-- an unauthenticated visitor can preview an invite before signing up. security
-- definer + granted to anon because the visitor isn't a group member yet, so
-- group_invites_select / groups_select / group_members_select would otherwise
-- hide this from them entirely. Returns no rows for an invalid/expired code.
create or replace function public.get_invite_preview(invite_code text)
returns table(group_id uuid, group_name text, inviter_name text, member_count integer, members jsonb)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_invite record;
begin
  select * into v_invite from public.group_invites
   where code = invite_code and revoked = false and (expires_at is null or expires_at > now());

  if v_invite is null then
    return;
  end if;

  return query
  select
    g.id,
    g.name,
    p.display_name,
    (select count(*)::int from public.group_members gm where gm.group_id = g.id),
    (select coalesce(jsonb_agg(jsonb_build_object('display_name', pr.display_name, 'avatar_color', pr.avatar_color)), '[]'::jsonb)
       from public.group_members gm2
       join public.profiles pr on pr.id = gm2.user_id
       where gm2.group_id = g.id)
  from public.groups g
  join public.profiles p on p.id = v_invite.created_by
  where g.id = v_invite.group_id;
end;
$$;

grant execute on function public.get_invite_preview(text) to anon, authenticated;

-- Switches which group is "active" for the caller. Validates membership
-- explicitly so the error is clear, even though profiles_update's RLS
-- with check would also block a non-member group id.
create or replace function public.switch_active_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.group_members where group_id = p_group_id and user_id = auth.uid()
  ) then
    raise exception 'Not a member of that group';
  end if;

  update public.profiles set active_group_id = p_group_id where id = auth.uid();
end;
$$;

grant execute on function public.switch_active_group(uuid) to authenticated;

-- Saves a month's budget and replaces its category allocations in one
-- transaction, so a failure part-way can't leave a budget with its
-- allocations wiped. security invoker: the budgets/budget_categories RLS
-- policies still decide whether the caller may write.
-- p_allocations: [{ "category_id": uuid, "allocated_amount": number }, ...]
create or replace function public.save_budget(p_group_id uuid, p_month int, p_year int, p_total numeric, p_allocations jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_budget_id uuid;
begin
  insert into public.budgets (group_id, month, year, total_amount)
  values (p_group_id, p_month, p_year, p_total)
  on conflict (group_id, month, year) do update set total_amount = excluded.total_amount
  returning id into v_budget_id;

  delete from public.budget_categories where budget_id = v_budget_id;

  insert into public.budget_categories (budget_id, category_id, allocated_amount)
  select v_budget_id, (a->>'category_id')::uuid, (a->>'allocated_amount')::numeric
  from jsonb_array_elements(p_allocations) a
  where (a->>'allocated_amount')::numeric > 0;

  return v_budget_id;
end;
$$;

grant execute on function public.save_budget(uuid, int, int, numeric, jsonb) to authenticated;

-- ============================================================
-- Recurring expenses
-- A rule per recurring payment; each due date becomes a real expenses row
-- (tagged with recurring_id), so budgets, history and totals need no changes.
-- ============================================================

create table if not exists public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade not null,
  category_id uuid references public.categories(id) not null,
  paid_by uuid references public.profiles(id) not null,
  amount numeric(12,2) not null check (amount > 0),
  note text,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly', 'yearly')),
  -- Every due date is computed from start_date, so month-end dates don't drift
  -- (31 Jan → 28 Feb → 31 Mar).
  start_date date not null,
  -- Position in the series of next_due_date. Stored with the date so the daily
  -- job finds due rules by index instead of computing dates.
  next_index integer not null default 0,
  -- null once the series has ended.
  next_due_date date,
  end_type text not null default 'never' check (end_type in ('never', 'on_date', 'after_count')),
  end_date date,
  max_occurrences integer check (max_occurrences is null or max_occurrences > 0),
  occurrences_created integer not null default 0,
  -- false = paused
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check (end_type <> 'on_date' or end_date is not null),
  check (end_type <> 'after_count' or max_occurrences is not null)
);

create index if not exists recurring_expenses_group_idx on public.recurring_expenses (group_id);
-- The only rows the daily job ever reads.
create index if not exists recurring_expenses_due_idx on public.recurring_expenses (next_due_date)
  where is_active and next_due_date is not null;

-- Past payments stay when their rule is deleted.
alter table public.expenses add column if not exists recurring_id uuid references public.recurring_expenses(id) on delete set null;
-- One payment per rule per date, however often (or from however many devices)
-- the generation runs.
create unique index if not exists expenses_recurring_date_key on public.expenses (recurring_id, expense_date)
  where recurring_id is not null;

alter table public.recurring_expenses enable row level security;

drop policy if exists "recurring_expenses_select" on public.recurring_expenses;
create policy "recurring_expenses_select" on public.recurring_expenses for select using (
  group_id in (select public.user_group_ids())
);
drop policy if exists "recurring_expenses_insert" on public.recurring_expenses;
create policy "recurring_expenses_insert" on public.recurring_expenses for insert with check (
  group_id in (select public.user_group_ids())
  and exists (
    select 1 from public.group_members gm
    where gm.group_id = recurring_expenses.group_id and gm.user_id = recurring_expenses.paid_by
  )
);
drop policy if exists "recurring_expenses_update" on public.recurring_expenses;
create policy "recurring_expenses_update" on public.recurring_expenses for update
  using (group_id in (select public.user_group_ids()))
  with check (
    group_id in (select public.user_group_ids())
    and exists (
      select 1 from public.group_members gm
      where gm.group_id = recurring_expenses.group_id and gm.user_id = recurring_expenses.paid_by
    )
  );
drop policy if exists "recurring_expenses_delete" on public.recurring_expenses;
create policy "recurring_expenses_delete" on public.recurring_expenses for delete using (
  group_id in (select public.user_group_ids())
);

-- "Today" for recurring payments: the date in the UAE, the app's home zone.
-- Note: todayDate() in src/features/dashboard/dates.ts is still the UTC date,
-- so the two differ between midnight and 4am UAE time.
create or replace function public.recurring_today()
returns date
language sql
stable
as $$
  select (now() at time zone 'Asia/Dubai')::date
$$;

-- The n-th date (0-based) of a series. Mirrored by occurrence() in src/lib/recurring.ts.
create or replace function public.recurring_occurrence(p_start date, p_frequency text, p_n integer)
returns date
language sql
immutable
as $$
  select case p_frequency
    when 'daily' then p_start + p_n
    when 'weekly' then p_start + 7 * p_n
    when 'monthly' then (p_start + make_interval(months => p_n))::date
    when 'yearly' then (p_start + make_interval(years => p_n))::date
  end
$$;

-- The due date at p_index, or null when the series has ended by then.
create or replace function public.recurring_next_due(
  p_start date, p_frequency text, p_index integer,
  p_end_type text, p_end_date date, p_max integer, p_created integer
)
returns date
language sql
immutable
as $$
  select case
    when p_end_type = 'after_count' and p_created >= p_max then null
    when p_end_type = 'on_date' and public.recurring_occurrence(p_start, p_frequency, p_index) > p_end_date then null
    else public.recurring_occurrence(p_start, p_frequency, p_index)
  end
$$;

-- Index of the first date in the series on or after p_from.
create or replace function public.recurring_first_index_on_or_after(p_start date, p_frequency text, p_from date)
returns integer
language plpgsql
immutable
as $$
declare
  n integer;
begin
  if p_from <= p_start then
    return 0;
  end if;
  -- Estimate, then step to the exact index (month-end clamping can be off by one).
  n := case p_frequency
    when 'daily' then p_from - p_start
    when 'weekly' then (p_from - p_start) / 7
    when 'monthly' then ((extract(year from p_from) - extract(year from p_start)) * 12
                         + extract(month from p_from) - extract(month from p_start))::int
    when 'yearly' then (extract(year from p_from) - extract(year from p_start))::int
  end;
  while n > 0 and public.recurring_occurrence(p_start, p_frequency, n - 1) >= p_from loop
    n := n - 1;
  end loop;
  while public.recurring_occurrence(p_start, p_frequency, n) < p_from loop
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Creates the expenses for every due date up to p_today, for one group or (from
-- the daily cron job) all groups. Returns how many expenses it inserted.
-- A rule linked to a debt is that debt's EMI (see Debts below): each payment is
-- tagged with the debt, the last one is only what's left, and the rule ends
-- once the debt is paid off. Mirrored by emiDueThrough() in src/lib/recurring.ts.
-- security definer: the cron job has no auth.uid(), so RLS would hide every
-- row. Not callable by app users directly; they go through catch_up_recurring().
create or replace function public.process_recurring_expenses(p_group_id uuid default null, p_today date default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := coalesce(p_today, public.recurring_today());
  r public.recurring_expenses%rowtype;
  v_inserted integer := 0;
  v_rows integer;
  v_steps integer;
  -- What's left on an EMI's debt; null for other rules.
  v_left numeric;
  v_amount numeric;
begin
  -- skip locked: an overlapping run (cron + an app catch-up) leaves the rule to
  -- whichever run locked it first instead of waiting on it.
  for r in
    select * from public.recurring_expenses
     where is_active
       and next_due_date is not null
       and next_due_date <= v_today
       and (p_group_id is null or group_id = p_group_id)
     for update skip locked
  loop
    -- The payer left the group: pause instead of logging spend in their name.
    if not exists (
      select 1 from public.group_members gm where gm.group_id = r.group_id and gm.user_id = r.paid_by
    ) then
      update public.recurring_expenses set is_active = false, updated_at = now() where id = r.id;
      continue;
    end if;

    v_left := case when r.debt_id is not null then public.debt_left(r.debt_id) end;
    v_steps := 0;
    -- Capped so a long-missed daily rule can't run away in one call; the next
    -- run carries on from where this one stopped.
    while r.next_due_date is not null and r.next_due_date <= v_today and v_steps < 400 loop
      -- Paid off (by hand, say) before this EMI came due: log nothing more.
      exit when v_left <= 0;
      v_amount := case when v_left is null then r.amount else least(r.amount, v_left) end;
      insert into public.expenses (group_id, kind, category_id, paid_by, amount, note, expense_date, recurring_id, debt_id)
      values (r.group_id, r.kind, r.category_id, r.paid_by, v_amount, r.note, r.next_due_date, r.id, r.debt_id)
      on conflict (recurring_id, expense_date) where recurring_id is not null do nothing;
      get diagnostics v_rows = row_count;
      v_inserted := v_inserted + v_rows;
      if v_rows > 0 then
        v_left := v_left - v_amount;
      end if;

      -- Counted even on a conflict: a payment for that date exists either way.
      r.occurrences_created := r.occurrences_created + 1;
      r.next_index := r.next_index + 1;
      r.next_due_date := public.recurring_next_due(
        r.start_date, r.frequency, r.next_index, r.end_type, r.end_date, r.max_occurrences, r.occurrences_created
      );
      v_steps := v_steps + 1;
    end loop;

    -- An EMI whose debt is paid off has ended.
    if v_left <= 0 then
      r.next_due_date := null;
    end if;

    update public.recurring_expenses
       set next_index = r.next_index,
           next_due_date = r.next_due_date,
           occurrences_created = r.occurrences_created,
           updated_at = now()
     where id = r.id;
  end loop;

  return v_inserted;
end;
$$;

revoke execute on function public.process_recurring_expenses(uuid, date) from public, anon, authenticated;

-- Run by the app when it opens: a safety net for missed cron runs. A no-op
-- (one index lookup) when nothing is due.
create or replace function public.catch_up_recurring(p_group_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.group_members where group_id = p_group_id and user_id = auth.uid()
  ) then
    raise exception 'Not a member of that group';
  end if;

  return public.process_recurring_expenses(p_group_id);
end;
$$;

grant execute on function public.catch_up_recurring(uuid) to authenticated;

-- Creates a rule and, when it starts today or earlier, its first payment, in
-- one transaction. Ids come from the device, so a retried call is a no-op.
-- security invoker: RLS decides whether the caller may write.
-- p_rule: { id, group_id, kind, category_id, paid_by, amount, note, frequency,
--           start_date, end_type, end_date, max_occurrences, debt_id }
-- kind is optional ('expense' when missing); income rules have no category_id.
-- debt_id (optional) makes the rule that debt's EMI: with no category_id it
-- takes the debt's, and its first payment is at most what's left.
create or replace function public.create_recurring_expense(
  p_rule jsonb,
  p_first_expense_id uuid default null,
  p_first_created_at timestamptz default null
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := (p_rule->>'id')::uuid;
  v_kind text := coalesce(p_rule->>'kind', 'expense');
  v_start date := (p_rule->>'start_date')::date;
  v_frequency text := p_rule->>'frequency';
  v_end_type text := coalesce(p_rule->>'end_type', 'never');
  v_end_date date := (p_rule->>'end_date')::date;
  v_max integer := (p_rule->>'max_occurrences')::integer;
  v_first boolean := p_first_expense_id is not null
    and v_start <= public.recurring_today()
    and (v_end_type <> 'on_date' or v_start <= v_end_date);
  v_created integer := case when v_first then 1 else 0 end;
  v_debt uuid := (p_rule->>'debt_id')::uuid;
  v_category uuid := (p_rule->>'category_id')::uuid;
  v_amount numeric := (p_rule->>'amount')::numeric;
  v_first_amount numeric;
begin
  -- A debt made offline had no category yet when its EMI was queued.
  if v_debt is not null and v_category is null then
    select d.category_id into v_category from public.debts d where d.id = v_debt;
  end if;

  insert into public.recurring_expenses (
    id, group_id, kind, category_id, paid_by, amount, note, frequency, start_date,
    end_type, end_date, max_occurrences, occurrences_created, next_index, next_due_date, debt_id
  ) values (
    v_id, (p_rule->>'group_id')::uuid, v_kind, v_category, (p_rule->>'paid_by')::uuid,
    v_amount, nullif(p_rule->>'note', ''), v_frequency, v_start,
    v_end_type, v_end_date, v_max, v_created, v_created,
    public.recurring_next_due(v_start, v_frequency, v_created, v_end_type, v_end_date, v_max, v_created),
    v_debt
  )
  on conflict (id) do nothing;

  -- An earlier attempt already got this far.
  if not found then
    return;
  end if;

  if v_first then
    v_first_amount := case when v_debt is null then v_amount else least(v_amount, public.debt_left(v_debt)) end;
    if v_first_amount > 0 then
      insert into public.expenses (id, group_id, kind, category_id, paid_by, amount, note, expense_date, recurring_id, debt_id, created_at)
      values (
        p_first_expense_id, (p_rule->>'group_id')::uuid, v_kind, v_category, (p_rule->>'paid_by')::uuid,
        v_first_amount, nullif(p_rule->>'note', ''), v_start, v_id, v_debt, coalesce(p_first_created_at, now())
      )
      on conflict do nothing;
    end if;
  end if;
end;
$$;

grant execute on function public.create_recurring_expense(jsonb, uuid, timestamptz) to authenticated;

-- Saves an edited rule. Changes apply to future payments only. A new schedule
-- (frequency or start date) restarts from its first date on or after today;
-- an ended rule whose end was extended resumes from today, never backfilling.
-- p_rule: same shape as create_recurring_expense. kind can't change.
create or replace function public.update_recurring_expense(p_rule jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := (p_rule->>'id')::uuid;
  v_old public.recurring_expenses%rowtype;
  v_start date := (p_rule->>'start_date')::date;
  v_frequency text := p_rule->>'frequency';
  v_end_type text := coalesce(p_rule->>'end_type', 'never');
  v_end_date date := (p_rule->>'end_date')::date;
  v_max integer := (p_rule->>'max_occurrences')::integer;
  v_index integer;
begin
  select * into v_old from public.recurring_expenses where id = v_id for update;
  if not found then
    raise exception 'Recurring payment not found';
  end if;

  if v_old.frequency <> v_frequency or v_old.start_date <> v_start then
    v_index := public.recurring_first_index_on_or_after(v_start, v_frequency, public.recurring_today());
  elsif v_old.next_due_date is null then
    v_index := greatest(v_old.next_index, public.recurring_first_index_on_or_after(v_start, v_frequency, public.recurring_today()));
  else
    v_index := v_old.next_index;
  end if;

  update public.recurring_expenses set
    category_id = (p_rule->>'category_id')::uuid,
    paid_by = (p_rule->>'paid_by')::uuid,
    amount = (p_rule->>'amount')::numeric,
    note = nullif(p_rule->>'note', ''),
    frequency = v_frequency,
    start_date = v_start,
    end_type = v_end_type,
    end_date = v_end_date,
    max_occurrences = v_max,
    next_index = v_index,
    next_due_date = public.recurring_next_due(v_start, v_frequency, v_index, v_end_type, v_end_date, v_max, v_old.occurrences_created),
    updated_at = now()
  where id = v_id;
end;
$$;

grant execute on function public.update_recurring_expense(jsonb) to authenticated;

-- Pauses or resumes a rule. Resuming skips the dates missed while paused: the
-- next payment is the first date on or after today.
create or replace function public.set_recurring_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.recurring_expenses%rowtype;
  v_index integer;
begin
  select * into r from public.recurring_expenses where id = p_id for update;
  if not found then
    raise exception 'Recurring payment not found';
  end if;

  v_index := case
    when p_active then greatest(r.next_index, public.recurring_first_index_on_or_after(r.start_date, r.frequency, public.recurring_today()))
    else r.next_index
  end;

  update public.recurring_expenses set
    is_active = p_active,
    next_index = v_index,
    next_due_date = public.recurring_next_due(r.start_date, r.frequency, v_index, r.end_type, r.end_date, r.max_occurrences, r.occurrences_created),
    updated_at = now()
  where id = p_id;
end;
$$;

grant execute on function public.set_recurring_active(uuid, boolean) to authenticated;

-- Daily at 00:05 UTC (the date basis above). pg_cron is available on every
-- Supabase plan; scheduling a job under an existing name replaces it.
create extension if not exists pg_cron;
select cron.schedule('process-recurring-expenses', '5 0 * * *', $$select public.process_recurring_expenses()$$);

-- ============================================================
-- Income
-- Income shares the ledger: kind = 'income' rows are money in and have no
-- category. Budgets and categories only count kind = 'expense', so existing
-- rows stay expenses. Recurring rules carry the same kind (a salary is a
-- recurring income) and copy it onto every row they create.
-- ============================================================

alter table public.expenses add column if not exists kind text not null default 'expense' check (kind in ('expense', 'income'));
alter table public.expenses alter column category_id drop not null;
alter table public.expenses drop constraint if exists expenses_kind_shape;
alter table public.expenses add constraint expenses_kind_shape check (
  (kind = 'expense' and category_id is not null) or (kind = 'income' and category_id is null)
);

alter table public.recurring_expenses add column if not exists kind text not null default 'expense' check (kind in ('expense', 'income'));
alter table public.recurring_expenses alter column category_id drop not null;
alter table public.recurring_expenses drop constraint if exists recurring_expenses_kind_shape;
alter table public.recurring_expenses add constraint recurring_expenses_kind_shape check (
  (kind = 'expense' and category_id is not null) or (kind = 'income' and category_id is null)
);

-- ============================================================
-- Seed: default categories
-- ============================================================
insert into public.categories (name, icon, color, bg_color, is_default) values
  ('Groceries',       'ShoppingCart', '#2E9E6B', '#E6F4EC', true),
  ('Eating out',      'ForkKnife',    '#E5683E', '#FBE8E1', true),
  ('Bills & Utilities','Lightning',   '#3B6FF6', '#E9F0FE', true),
  ('Transport',       'Car',          '#1FA0A6', '#E0F3F4', true),
  ('Shopping',        'ShoppingBag',  '#8A5CF0', '#EFE9FD', true)
on conflict ((lower(name))) where group_id is null do nothing;

-- ============================================================
-- Feature flags
-- A flag is on for a user when their override says so, else when it is on for
-- everyone. Only security definer functions write these tables: profiles is
-- world-readable and self-updatable, so a flag there would let users switch
-- themselves on. Admins are listed in app_admins, added by hand in the SQL
-- editor:
--   insert into public.app_admins (user_id) values ('<auth user id>');
-- ============================================================

create table if not exists public.feature_flags (
  key text primary key,
  description text,
  enabled_for_all boolean not null default false,
  updated_at timestamptz default now() not null
);

-- enabled = false keeps the flag off for that user even after it is on for everyone.
create table if not exists public.user_feature_flags (
  user_id uuid references public.profiles(id) on delete cascade not null,
  flag_key text references public.feature_flags(key) on delete cascade not null,
  enabled boolean not null,
  updated_at timestamptz default now() not null,
  primary key (user_id, flag_key)
);

create table if not exists public.app_admins (
  user_id uuid references public.profiles(id) on delete cascade primary key,
  created_at timestamptz default now() not null
);

alter table public.feature_flags enable row level security;
alter table public.user_feature_flags enable row level security;
alter table public.app_admins enable row level security;

-- Reads only; no insert/update/delete policies, so clients can't write.
drop policy if exists "feature_flags_select" on public.feature_flags;
create policy "feature_flags_select" on public.feature_flags for select to authenticated using (true);
drop policy if exists "user_feature_flags_select" on public.user_feature_flags;
create policy "user_feature_flags_select" on public.user_feature_flags for select using (user_id = auth.uid());

create or replace function public.has_feature(p_user uuid, p_key text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (select u.enabled from public.user_feature_flags u where u.user_id = p_user and u.flag_key = p_key),
    (select f.enabled_for_all from public.feature_flags f where f.key = p_key),
    false
  )
$$;

revoke execute on function public.has_feature(uuid, text) from public, anon, authenticated;

-- The flags on for the signed-in user.
create or replace function public.my_features()
returns text[]
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(array_agg(f.key order by f.key), '{}')
    from public.feature_flags f
   where auth.uid() is not null and public.has_feature(auth.uid(), f.key)
$$;

revoke execute on function public.my_features() from public, anon;
grant execute on function public.my_features() to authenticated;

create or replace function public.is_app_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid())
$$;

revoke execute on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

create or replace function public.assert_app_admin()
returns void
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not public.is_app_admin() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.assert_app_admin() from public, anon, authenticated;

create or replace function public.admin_list_flags()
returns table (key text, description text, enabled_for_all boolean, user_count bigint)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  perform public.assert_app_admin();
  return query
    select f.key, f.description, f.enabled_for_all,
           (select count(*) from public.user_feature_flags u where u.flag_key = f.key)
      from public.feature_flags f
     order by f.key;
end;
$$;

create or replace function public.admin_set_flag_global(p_key text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_app_admin();
  update public.feature_flags set enabled_for_all = p_enabled, updated_at = now() where key = p_key;
  if not found then
    raise exception 'Unknown flag %', p_key;
  end if;
end;
$$;

-- Users with an override for a flag, with their email for telling people apart.
create or replace function public.admin_list_flag_users(p_key text)
returns table (user_id uuid, display_name text, email text, avatar_color text, enabled boolean)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  perform public.assert_app_admin();
  return query
    select u.user_id, p.display_name, au.email::text, p.avatar_color, u.enabled
      from public.user_feature_flags u
      join public.profiles p on p.id = u.user_id
      left join auth.users au on au.id = u.user_id
     where u.flag_key = p_key
     order by p.display_name;
end;
$$;

create or replace function public.admin_find_users(p_query text)
returns table (user_id uuid, display_name text, email text, avatar_color text)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_pattern text := '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform public.assert_app_admin();
  if length(trim(coalesce(p_query, ''))) < 2 then
    return;
  end if;
  return query
    select p.id, p.display_name, au.email::text, p.avatar_color
      from public.profiles p
      left join auth.users au on au.id = p.id
     where p.display_name ilike v_pattern or au.email ilike v_pattern
     order by p.display_name
     limit 20;
end;
$$;

-- p_enabled null removes the override, so the user follows the global switch.
create or replace function public.admin_set_user_flag(p_user uuid, p_key text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_app_admin();
  if p_enabled is null then
    delete from public.user_feature_flags where user_id = p_user and flag_key = p_key;
  else
    insert into public.user_feature_flags (user_id, flag_key, enabled)
    values (p_user, p_key, p_enabled)
    on conflict (user_id, flag_key) do update set enabled = excluded.enabled, updated_at = now();
  end if;
end;
$$;

revoke execute on function public.admin_list_flags() from public, anon;
revoke execute on function public.admin_set_flag_global(text, boolean) from public, anon;
revoke execute on function public.admin_list_flag_users(text) from public, anon;
revoke execute on function public.admin_find_users(text) from public, anon;
revoke execute on function public.admin_set_user_flag(uuid, text, boolean) from public, anon;
grant execute on function public.admin_list_flags() to authenticated;
grant execute on function public.admin_set_flag_global(text, boolean) to authenticated;
grant execute on function public.admin_list_flag_users(text) to authenticated;
grant execute on function public.admin_find_users(text) to authenticated;
grant execute on function public.admin_set_user_flag(uuid, text, boolean) to authenticated;

insert into public.feature_flags (key, description) values
  ('apple_pay_autolog', 'Log Apple Pay payments from a Shortcuts automation')
on conflict (key) do nothing;

-- ============================================================
-- Apple Pay auto-log (behind the apple_pay_autolog flag)
-- A Shortcuts "Transaction" automation on the user's iPhone posts each Apple
-- Pay payment to /api/autolog with the user's private key, which calls
-- autolog_ingest(). A shop with a rule in the user's group is logged as an
-- expense; anything else waits in autolog_inbox (To review), which budgets
-- don't read. Keys are stored only as sha256 hashes.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- 'apple_pay' rows came from autolog_ingest() or autolog_review().
alter table public.expenses add column if not exists source text not null default 'manual';
alter table public.expenses drop constraint if exists expenses_source_check;
alter table public.expenses add constraint expenses_source_check check (source in ('manual', 'apple_pay'));
-- Stops a payment the shortcut sends twice from being logged twice.
alter table public.expenses add column if not exists dedupe_key text;
create unique index if not exists expenses_dedupe_key_idx on public.expenses (dedupe_key) where dedupe_key is not null;

-- One per user: where their payments go and how.
create table if not exists public.autolog_connections (
  user_id uuid references public.profiles(id) on delete cascade primary key,
  group_id uuid references public.groups(id) on delete cascade not null,
  key_hash bytea not null unique,
  key_last4 text not null,
  -- auto: shops with a rule are logged straight away; ask: everything waits for review.
  mode text not null default 'auto' check (mode in ('auto', 'ask')),
  paused boolean not null default false,
  created_at timestamptz default now() not null,
  last_received_at timestamptz,
  last_test_at timestamptz
);

-- Shop → category, per group, learned from To review.
create table if not exists public.merchant_rules (
  group_id uuid references public.groups(id) on delete cascade not null,
  merchant_key text not null,
  merchant text not null,
  category_id uuid references public.categories(id) on delete cascade not null,
  created_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz default now() not null,
  primary key (group_id, merchant_key)
);

-- To review: payments not logged yet. Private to the person who paid.
create table if not exists public.autolog_inbox (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  merchant text not null,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'AED',
  card text,
  paid_at timestamptz not null,
  dedupe_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'logged', 'dismissed')),
  category_id uuid references public.categories(id) on delete set null,
  expense_id uuid references public.expenses(id) on delete set null,
  created_at timestamptz default now() not null
);

-- The key itself, encrypted in Supabase Vault, so its owner can copy it again
-- (autolog_reveal_key). key_hash is still what autolog_ingest() looks keys up by.
-- Null for keys made before keys were kept: those can only be replaced.
alter table public.autolog_connections add column if not exists key_secret_id uuid;

create index if not exists autolog_inbox_pending_idx on public.autolog_inbox (user_id, paid_at desc) where status = 'pending';

alter table public.autolog_connections enable row level security;
alter table public.merchant_rules enable row level security;
alter table public.autolog_inbox enable row level security;

-- Reads only (plus deleting a rule); every write goes through the functions below.
drop policy if exists "autolog_connections_select" on public.autolog_connections;
create policy "autolog_connections_select" on public.autolog_connections for select using (user_id = auth.uid());
drop policy if exists "merchant_rules_select" on public.merchant_rules;
create policy "merchant_rules_select" on public.merchant_rules for select using (group_id in (select public.user_group_ids()));
drop policy if exists "merchant_rules_delete" on public.merchant_rules;
create policy "merchant_rules_delete" on public.merchant_rules for delete using (group_id in (select public.user_group_ids()));
drop policy if exists "autolog_inbox_select" on public.autolog_inbox;
create policy "autolog_inbox_select" on public.autolog_inbox for select using (user_id = auth.uid());

-- Shop names compare case- and space-insensitively.
create or replace function public.autolog_merchant_key(p_merchant text)
returns text
language sql
immutable
set search_path = public
as $$
  select lower(regexp_replace(trim(coalesce(p_merchant, '')), '\s+', ' ', 'g'))
$$;

-- Makes (or replaces) the signed-in user's key and returns it. The key is
-- kept only encrypted in Vault, for autolog_reveal_key(); lookups use its hash.
create or replace function public.autolog_create_key(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := 'hk_' || encode(extensions.gen_random_bytes(16), 'hex');
  v_secret uuid;
begin
  if auth.uid() is null or not public.has_feature(auth.uid(), 'apple_pay_autolog') then
    raise exception 'Not available' using errcode = '42501';
  end if;
  if not exists (select 1 from public.group_members where group_id = p_group_id and user_id = auth.uid()) then
    raise exception 'Not a member of that group' using errcode = '42501';
  end if;

  -- Reuse this user's Vault entry when there is one, so replacing a key
  -- overwrites the old one instead of leaving it behind.
  select key_secret_id into v_secret from public.autolog_connections where user_id = auth.uid() for update;
  if v_secret is not null and exists (select 1 from vault.secrets where id = v_secret) then
    perform vault.update_secret(v_secret, v_key);
  else
    v_secret := vault.create_secret(v_key, null, 'Huddle Apple Pay auto-log key');
  end if;

  insert into public.autolog_connections (user_id, group_id, key_hash, key_last4, key_secret_id)
  values (auth.uid(), p_group_id, extensions.digest(v_key, 'sha256'), right(v_key, 4), v_secret)
  on conflict (user_id) do update
    set group_id = excluded.group_id,
        key_hash = excluded.key_hash,
        key_last4 = excluded.key_last4,
        key_secret_id = excluded.key_secret_id,
        paused = false,
        created_at = now();

  return v_key;
end;
$$;

-- The signed-in user's current key, so setup and settings can show it again.
-- Null when there's no connection, or the key was made before keys were kept.
create or replace function public.autolog_reveal_key()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_key text;
begin
  if auth.uid() is null or not public.has_feature(auth.uid(), 'apple_pay_autolog') then
    raise exception 'Not available' using errcode = '42501';
  end if;
  select s.decrypted_secret into v_key
    from public.autolog_connections c
    join vault.decrypted_secrets s on s.id = c.key_secret_id
   where c.user_id = auth.uid()
     -- Only the key that actually works: never a stale copy.
     and c.key_hash = extensions.digest(s.decrypted_secret, 'sha256');
  return v_key;
end;
$$;

-- Removes a connection's Vault entry when the connection goes (disconnect,
-- account deletion) or points at a different entry.
create or replace function public.autolog_forget_key_secret()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.key_secret_id is not null and (tg_op = 'DELETE' or new.key_secret_id is distinct from old.key_secret_id) then
    delete from vault.secrets where id = old.key_secret_id;
  end if;
  return null;
end;
$$;

drop trigger if exists autolog_connections_forget_key on public.autolog_connections;
create trigger autolog_connections_forget_key
  after update of key_secret_id or delete on public.autolog_connections
  for each row execute function public.autolog_forget_key_secret();

-- Null arguments leave that setting as it is.
create or replace function public.autolog_update_settings(p_mode text default null, p_paused boolean default null, p_group_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_group_id is not null and not exists (
    select 1 from public.group_members where group_id = p_group_id and user_id = auth.uid()
  ) then
    raise exception 'Not a member of that group' using errcode = '42501';
  end if;
  update public.autolog_connections
     set mode = coalesce(p_mode, mode),
         paused = coalesce(p_paused, paused),
         group_id = coalesce(p_group_id, group_id)
   where user_id = auth.uid();
end;
$$;

-- Forgets the key (its Vault entry goes too, by trigger); payments still in
-- To review stay there.
create or replace function public.autolog_disconnect()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.autolog_connections where user_id = auth.uid()
$$;

-- Called by /api/autolog with the key from the shortcut. Returns 'logged',
-- 'review', 'test' (amount 0: the setup test) or 'duplicate'. Errors:
-- 28000 unknown key, 42501 flag off / paused / left the group, 22023 bad amount.
create or replace function public.autolog_ingest(
  p_key text,
  p_amount numeric,
  p_currency text default 'AED',
  p_merchant text default null,
  p_card text default null,
  p_paid_at timestamptz default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.autolog_connections%rowtype;
  v_paid timestamptz := coalesce(p_paid_at, now());
  v_amount numeric(12,2) := round(p_amount, 2);
  v_currency text := upper(left(coalesce(nullif(trim(p_currency), ''), 'AED'), 3));
  v_merchant text := left(coalesce(nullif(regexp_replace(trim(coalesce(p_merchant, '')), '\s+', ' ', 'g'), ''), 'Apple Pay'), 120);
  v_merchant_key text;
  v_dedupe text;
  v_category uuid;
  v_rows integer;
begin
  if p_key is null or length(p_key) > 100 then
    raise exception 'Unknown key' using errcode = '28000';
  end if;
  select * into c from public.autolog_connections where key_hash = extensions.digest(p_key, 'sha256');
  if not found then
    raise exception 'Unknown key' using errcode = '28000';
  end if;
  if not public.has_feature(c.user_id, 'apple_pay_autolog') then
    raise exception 'Not available' using errcode = '42501';
  end if;
  if c.paused then
    raise exception 'Paused' using errcode = '42501';
  end if;
  if v_amount is null or v_amount < 0 or v_amount > 1000000 then
    raise exception 'Bad amount' using errcode = '22023';
  end if;

  if v_amount = 0 then
    update public.autolog_connections set last_test_at = now(), last_received_at = now() where user_id = c.user_id;
    return 'test';
  end if;

  if not exists (select 1 from public.group_members where group_id = c.group_id and user_id = c.user_id) then
    raise exception 'Not a member of that group' using errcode = '42501';
  end if;

  update public.autolog_connections set last_received_at = now() where user_id = c.user_id;

  v_merchant_key := public.autolog_merchant_key(v_merchant);
  v_dedupe := c.user_id || ':' || v_amount || ':' || v_merchant_key || ':'
    || to_char(date_trunc('minute', v_paid at time zone 'utc'), 'YYYYMMDDHH24MI');
  if exists (select 1 from public.expenses where dedupe_key = v_dedupe)
     or exists (select 1 from public.autolog_inbox where dedupe_key = v_dedupe) then
    return 'duplicate';
  end if;

  if c.mode = 'auto' and v_currency = 'AED' then
    select category_id into v_category from public.merchant_rules
     where group_id = c.group_id and merchant_key = v_merchant_key;
  end if;

  if v_category is not null then
    -- created_at = when they paid, so the row sorts and shows that time.
    insert into public.expenses (group_id, kind, category_id, paid_by, amount, note, expense_date, created_at, source, dedupe_key)
    values (c.group_id, 'expense', v_category, c.user_id, v_amount, v_merchant,
            (v_paid at time zone 'Asia/Dubai')::date, v_paid, 'apple_pay', v_dedupe)
    on conflict (dedupe_key) where dedupe_key is not null do nothing;
    get diagnostics v_rows = row_count;
    return case when v_rows = 0 then 'duplicate' else 'logged' end;
  end if;

  insert into public.autolog_inbox (group_id, user_id, merchant, amount, currency, card, paid_at, dedupe_key)
  values (c.group_id, c.user_id, v_merchant, v_amount, v_currency, left(nullif(trim(p_card), ''), 60), v_paid, v_dedupe)
  on conflict (dedupe_key) do nothing;
  get diagnostics v_rows = row_count;
  return case when v_rows = 0 then 'duplicate' else 'review' end;
end;
$$;

-- Logs a To review payment as an expense; p_remember files that shop under
-- the category from now on. A payment in another currency needs p_amount, what
-- it came to in AED, since expenses have no currency. Returns the new expense id.
drop function if exists public.autolog_review(uuid, uuid, boolean);
create or replace function public.autolog_review(p_inbox_id uuid, p_category_id uuid, p_remember boolean default true, p_amount numeric default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.autolog_inbox%rowtype;
  v_expense uuid;
  v_amount numeric(12,2);
begin
  select * into r from public.autolog_inbox
   where id = p_inbox_id and user_id = auth.uid() and status = 'pending'
   for update;
  if not found then
    raise exception 'Nothing to review' using errcode = 'P0002';
  end if;
  v_amount := case when r.currency = 'AED' then r.amount else round(p_amount, 2) end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000 then
    raise exception 'Enter the amount in AED' using errcode = '22023';
  end if;
  if not exists (select 1 from public.group_members where group_id = r.group_id and user_id = auth.uid()) then
    raise exception 'Not a member of that group' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.categories where id = p_category_id and (group_id is null or group_id = r.group_id)
  ) then
    raise exception 'Unknown category' using errcode = '22023';
  end if;

  insert into public.expenses (group_id, kind, category_id, paid_by, amount, note, expense_date, created_at, source, dedupe_key)
  values (r.group_id, 'expense', p_category_id, r.user_id, v_amount, r.merchant,
          (r.paid_at at time zone 'Asia/Dubai')::date, r.paid_at, 'apple_pay', r.dedupe_key)
  returning id into v_expense;

  update public.autolog_inbox
     set status = 'logged', category_id = p_category_id, expense_id = v_expense
   where id = r.id;

  if p_remember then
    insert into public.merchant_rules (group_id, merchant_key, merchant, category_id, created_by)
    values (r.group_id, public.autolog_merchant_key(r.merchant), r.merchant, p_category_id, auth.uid())
    on conflict (group_id, merchant_key) do update
      set category_id = excluded.category_id, merchant = excluded.merchant, created_by = excluded.created_by, updated_at = now();
  end if;

  return v_expense;
end;
$$;

create or replace function public.autolog_dismiss(p_inbox_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.autolog_inbox set status = 'dismissed'
   where id = p_inbox_id and user_id = auth.uid() and status = 'pending'
$$;

-- Puts a logged or dismissed payment back in To review, deleting the expense
-- it created. A remembered shop rule stays.
create or replace function public.autolog_undo(p_inbox_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.autolog_inbox%rowtype;
begin
  select * into r from public.autolog_inbox where id = p_inbox_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'Nothing to undo' using errcode = 'P0002';
  end if;
  update public.autolog_inbox set status = 'pending', category_id = null, expense_id = null where id = r.id;
  if r.expense_id is not null then
    delete from public.expenses where id = r.expense_id;
  end if;
end;
$$;

revoke execute on function public.autolog_create_key(uuid) from public, anon;
revoke execute on function public.autolog_reveal_key() from public, anon;
revoke execute on function public.autolog_forget_key_secret() from public, anon, authenticated;
revoke execute on function public.autolog_update_settings(text, boolean, uuid) from public, anon;
revoke execute on function public.autolog_disconnect() from public, anon;
revoke execute on function public.autolog_review(uuid, uuid, boolean, numeric) from public, anon;
revoke execute on function public.autolog_dismiss(uuid) from public, anon;
revoke execute on function public.autolog_undo(uuid) from public, anon;
grant execute on function public.autolog_create_key(uuid) to authenticated;
grant execute on function public.autolog_reveal_key() to authenticated;
grant execute on function public.autolog_update_settings(text, boolean, uuid) to authenticated;
grant execute on function public.autolog_disconnect() to authenticated;
grant execute on function public.autolog_review(uuid, uuid, boolean, numeric) to authenticated;
grant execute on function public.autolog_dismiss(uuid) to authenticated;
grant execute on function public.autolog_undo(uuid) to authenticated;
-- The shortcut has no Supabase session: the key is its credential.
revoke execute on function public.autolog_ingest(text, numeric, text, text, text, timestamptz) from public;
grant execute on function public.autolog_ingest(text, numeric, text, text, text, timestamptz) to anon, authenticated;

-- ============================================================
-- Debts (behind the debts flag)
-- What a group owes: a car loan paid by EMI, a credit card or a loan from
-- family paid by hand. A debt stores only what was left to pay when it was
-- added; what's left now is always worked out from what happened since
-- (debt_balances() below), so deleting a payment in History puts it back on
-- the debt and the balance can't drift.
--   Payments that are spending are ordinary expenses tagged with debt_id, so
--   budgets, History and totals need no changes. An EMI is a recurring rule
--   tagged with debt_id.
--   Everything else is a debt_entries row: charges (interest, fees, borrowed
--   more), corrections to match the lender, and payments on a debt kept
--   outside the budget.
-- ============================================================

insert into public.feature_flags (key, description) values
  ('debts', 'Track loans and other debts, paid by EMI or by hand')
on conflict (key) do nothing;

create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups(id) on delete cascade not null,
  name text not null check (btrim(name) <> ''),
  lender text,
  -- Sets the icon and form defaults only; every type works the same way.
  type text not null default 'loan' check (type in ('loan', 'credit_card', 'personal', 'other')),
  -- Left to pay on the day it was added to Huddle.
  opening_balance numeric(12,2) not null check (opening_balance > 0),
  -- The full amount, for "% paid". Optional.
  original_amount numeric(12,2) check (original_amount is null or original_amount > 0),
  -- false: payments lower the balance but stay out of budgets, as debt_entries
  -- 'payment' rows (a credit card whose purchases are already logged).
  counts_as_spending boolean not null default true,
  -- What its payments are filed under.
  category_id uuid references public.categories(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  -- Lets debt_entries check it is in its debt's group.
  unique (id, group_id)
);

create index if not exists debts_group_idx on public.debts (group_id);

create table if not exists public.debt_entries (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null,
  group_id uuid references public.groups(id) on delete cascade not null,
  -- charge: owed more. payment: paid, on a debt outside the budget.
  -- correction: the signed difference that makes the balance match the lender.
  type text not null check (type in ('charge', 'payment', 'correction')),
  amount numeric(12,2) not null,
  entry_date date not null,
  paid_by uuid references public.profiles(id),
  note text,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz default now() not null,
  foreign key (debt_id, group_id) references public.debts (id, group_id) on delete cascade,
  check (case when type = 'correction' then amount <> 0 else amount > 0 end),
  check (type <> 'payment' or paid_by is not null)
);

create index if not exists debt_entries_debt_idx on public.debt_entries (debt_id);

-- Payments that are spending. They stay in History when their debt is deleted.
alter table public.expenses add column if not exists debt_id uuid references public.debts(id) on delete set null;
create index if not exists expenses_debt_idx on public.expenses (debt_id) where debt_id is not null;
alter table public.expenses drop constraint if exists expenses_debt_kind;
alter table public.expenses add constraint expenses_debt_kind check (debt_id is null or kind = 'expense');

-- A debt's EMI. One per debt; the rule keeps running if its debt is deleted.
alter table public.recurring_expenses add column if not exists debt_id uuid references public.debts(id) on delete set null;
create unique index if not exists recurring_expenses_debt_key on public.recurring_expenses (debt_id) where debt_id is not null;
alter table public.recurring_expenses drop constraint if exists recurring_expenses_debt_kind;
alter table public.recurring_expenses add constraint recurring_expenses_debt_kind check (debt_id is null or kind = 'expense');

-- Gold debts: owed in grams of gold of one karat instead of money. For these,
-- opening_balance, original_amount and every entry amount are grams, and the
-- debt is valued at the latest gold price (gold_prices below) when shown.
--   A payment in gold is a 'payment' entry in grams, outside the budget.
--   A payment in cash is an expense in AED with debt_grams set to the grams it
--   settled (on a debt that counts as spending), or a 'payment' entry in grams
--   with cash_amount set to the AED paid (on one that doesn't).
alter table public.debts add column if not exists unit text not null default 'aed';
alter table public.debts add column if not exists gold_karat smallint;
alter table public.debts drop constraint if exists debts_unit_check;
alter table public.debts add constraint debts_unit_check check (unit in ('aed', 'gold'));
alter table public.debts drop constraint if exists debts_gold_karat_check;
alter table public.debts add constraint debts_gold_karat_check
  check (case when unit = 'gold' then coalesce(gold_karat in (24, 22, 21, 18), false) else gold_karat is null end);

alter table public.debt_entries add column if not exists cash_amount numeric(12,2);
alter table public.debt_entries drop constraint if exists debt_entries_cash_amount_check;
alter table public.debt_entries add constraint debt_entries_cash_amount_check
  check (cash_amount is null or (cash_amount > 0 and type = 'payment'));

alter table public.expenses add column if not exists debt_grams numeric(12,2);
alter table public.expenses drop constraint if exists expenses_debt_grams_check;
alter table public.expenses add constraint expenses_debt_grams_check check (debt_grams is null or debt_grams > 0);

-- A debt keeps the unit it was made with: its amounts only make sense in it.
create or replace function public.debts_keep_unit()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'A debt''s unit can''t change' using errcode = '23514';
end;
$$;

drop trigger if exists debts_keep_unit on public.debts;
create trigger debts_keep_unit
  before update of unit on public.debts
  for each row when (new.unit is distinct from old.unit)
  execute function public.debts_keep_unit();

-- An expense or rule may only point at a debt of its own group. security
-- invoker, so RLS on debts also hides other groups' debts from the check.
create or replace function public.check_debt_group()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_unit text;
begin
  select d.unit into v_unit from public.debts d where d.id = new.debt_id and d.group_id = new.group_id;
  if not found then
    raise exception 'That debt is not in this group' using errcode = '23503';
  end if;
  -- A gold debt has no EMI, and a payment towards one says how many grams it settled.
  if tg_table_name = 'recurring_expenses' and v_unit = 'gold' then
    raise exception 'A gold debt can''t have an EMI' using errcode = '23514';
  end if;
  -- Nested: NEW has no debt_grams on recurring_expenses.
  if tg_table_name = 'expenses' then
    if (v_unit = 'gold') <> (new.debt_grams is not null) then
      raise exception 'Only a payment towards a gold debt has grams' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists expenses_debt_group on public.expenses;
create trigger expenses_debt_group
  before insert or update of debt_id, group_id, debt_grams on public.expenses
  for each row when (new.debt_id is not null)
  execute function public.check_debt_group();

drop trigger if exists recurring_expenses_debt_group on public.recurring_expenses;
create trigger recurring_expenses_debt_group
  before insert or update of debt_id, group_id on public.recurring_expenses
  for each row when (new.debt_id is not null)
  execute function public.check_debt_group();

alter table public.debts enable row level security;
alter table public.debt_entries enable row level security;

-- Debts: any member can see, add, edit and delete them, like recurring payments.
drop policy if exists "debts_select" on public.debts;
create policy "debts_select" on public.debts for select using (
  group_id in (select public.user_group_ids())
);
drop policy if exists "debts_insert" on public.debts;
create policy "debts_insert" on public.debts for insert with check (
  group_id in (select public.user_group_ids())
);
drop policy if exists "debts_update" on public.debts;
create policy "debts_update" on public.debts for update
  using (group_id in (select public.user_group_ids()))
  with check (group_id in (select public.user_group_ids()));
drop policy if exists "debts_delete" on public.debts;
create policy "debts_delete" on public.debts for delete using (
  group_id in (select public.user_group_ids())
);

-- Entries are never edited, only added and deleted, like expenses.
drop policy if exists "debt_entries_select" on public.debt_entries;
create policy "debt_entries_select" on public.debt_entries for select using (
  group_id in (select public.user_group_ids())
);
drop policy if exists "debt_entries_insert" on public.debt_entries;
create policy "debt_entries_insert" on public.debt_entries for insert with check (
  group_id in (select public.user_group_ids())
  and (paid_by is null or exists (
    select 1 from public.group_members gm
    where gm.group_id = debt_entries.group_id and gm.user_id = debt_entries.paid_by
  ))
);
drop policy if exists "debt_entries_delete" on public.debt_entries;
create policy "debt_entries_delete" on public.debt_entries for delete using (
  group_id in (select public.user_group_ids())
);

-- What's left on each of a group's debts:
--   opening_balance + charges + corrections − payments
-- where payments are the debt's expenses plus its 'payment' entries. A debt is
-- paid off once left_to_pay is 0 or less. security invoker: RLS limits it to
-- the caller's groups.
create or replace function public.debt_balances(p_group_id uuid)
returns table (
  debt_id uuid,
  paid numeric,
  charged numeric,
  corrected numeric,
  left_to_pay numeric,
  last_payment_on date
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    d.id,
    coalesce(x.paid, 0) + coalesce(n.paid, 0),
    coalesce(n.charged, 0),
    coalesce(n.corrected, 0),
    d.opening_balance + coalesce(n.charged, 0) + coalesce(n.corrected, 0) - coalesce(x.paid, 0) - coalesce(n.paid, 0),
    -- greatest() skips nulls.
    greatest(x.last_on, n.last_on)
  from public.debts d
  left join lateral (
    -- A cash payment towards a gold debt takes off the grams it settled.
    select sum(case when d.unit = 'gold' then e.debt_grams else e.amount end) as paid, max(e.expense_date) as last_on
      from public.expenses e
     where e.debt_id = d.id and e.group_id = d.group_id
  ) x on true
  left join lateral (
    select
      sum(t.amount) filter (where t.type = 'payment') as paid,
      sum(t.amount) filter (where t.type = 'charge') as charged,
      sum(t.amount) filter (where t.type = 'correction') as corrected,
      max(t.entry_date) filter (where t.type = 'payment') as last_on
    from public.debt_entries t
    where t.debt_id = d.id
  ) n on true
  where d.group_id = p_group_id
$$;

revoke execute on function public.debt_balances(uuid) from public, anon;
grant execute on function public.debt_balances(uuid) to authenticated;

-- What's left on one debt, as debt_balances() works it out; null for a debt the
-- caller can't see. Used when an EMI is logged, to cap the last payment.
create or replace function public.debt_left(p_debt_id uuid)
returns numeric
language sql
stable
security invoker
set search_path = public
as $$
  select d.opening_balance
    + coalesce((select sum(case t.type when 'payment' then -t.amount else t.amount end)
                  from public.debt_entries t where t.debt_id = d.id), 0)
    - coalesce((select sum(case when d.unit = 'gold' then e.debt_grams else e.amount end) from public.expenses e
                 where e.debt_id = d.id and e.group_id = d.group_id), 0)
  from public.debts d
  where d.id = p_debt_id
$$;

revoke execute on function public.debt_left(uuid) from public, anon;
grant execute on function public.debt_left(uuid) to authenticated;

-- Creates a debt. Its payments go under the category picked, or else the
-- group's "Loans & EMIs", which the first debt creates. Ids come from the
-- device, so a retried call is a no-op. Returns the debt's category id.
-- security invoker: RLS decides whether the caller may write.
-- p_debt: { id, group_id, name, lender, type, opening_balance, original_amount,
--           counts_as_spending, category_id, unit, gold_karat }
-- unit defaults to 'aed'; a 'gold' debt's amounts are grams of gold_karat gold.
create or replace function public.create_debt(p_debt jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := (p_debt->>'id')::uuid;
  v_group uuid := (p_debt->>'group_id')::uuid;
  v_category uuid := (p_debt->>'category_id')::uuid;
begin
  if v_category is null then
    select c.id into v_category from public.categories c
     where c.group_id = v_group and lower(c.name) = lower('Loans & EMIs');
    if v_category is null then
      insert into public.categories (name, icon, color, bg_color, is_default, group_id)
      values ('Loans & EMIs', 'Bank', '#E5A020', '#FCF3E0', false, v_group)
      on conflict (group_id, (lower(name))) where group_id is not null do nothing
      returning id into v_category;
      -- Another device made it first.
      if v_category is null then
        select c.id into v_category from public.categories c
         where c.group_id = v_group and lower(c.name) = lower('Loans & EMIs');
      end if;
    end if;
  end if;

  insert into public.debts (
    id, group_id, name, lender, type, opening_balance, original_amount, counts_as_spending, category_id, unit, gold_karat
  ) values (
    v_id, v_group, btrim(p_debt->>'name'), nullif(btrim(p_debt->>'lender'), ''),
    coalesce(p_debt->>'type', 'loan'), (p_debt->>'opening_balance')::numeric,
    (p_debt->>'original_amount')::numeric, coalesce((p_debt->>'counts_as_spending')::boolean, true), v_category,
    coalesce(p_debt->>'unit', 'aed'), (p_debt->>'gold_karat')::smallint
  )
  on conflict (id) do nothing;

  -- On a retry, the category the first attempt saved.
  return (select d.category_id from public.debts d where d.id = v_id);
end;
$$;

revoke execute on function public.create_debt(jsonb) from public, anon;
grant execute on function public.create_debt(jsonb) to authenticated;

-- ============================================================
-- Gold price, for valuing gold debts
-- The latest price of a gram of 24K gold, fetched from GoldAPI.io by
-- /api/gold-price at most once a day (success or not) so it
-- stays inside the free plan. Other karats are worked out by purity. Only the
-- server reads and writes it, with the service role: RLS is on with no policies.
-- ============================================================

create table if not exists public.gold_prices (
  currency text primary key,
  gram_24k numeric(12,4) check (gram_24k is null or gram_24k > 0),
  -- When the source priced it.
  priced_at timestamptz,
  -- The last try to fetch it, successful or not.
  checked_at timestamptz not null default 'epoch',
  last_error text
);

alter table public.gold_prices enable row level security;

insert into public.gold_prices (currency) values ('AED') on conflict (currency) do nothing;

-- ============================================================
-- Editing a transaction
-- update_expense() is the only way to change a logged expense or income:
-- there is no UPDATE policy on expenses, so the group, kind, source and links
-- (recurring payment, debt, Apple Pay dedupe key) can never be changed by an
-- edit. Any member of the group can edit, as any member can delete.
-- The amount stays as it was on an Apple Pay entry (it's what was paid) and on
-- a payment towards a gold debt (it settled a set number of grams).
-- A new category on an Apple Pay entry also files that shop under it for the
-- next payment there, as To review does.
-- ============================================================

create or replace function public.update_expense(
  p_id uuid,
  p_category_id uuid,
  p_paid_by uuid,
  p_amount numeric,
  p_note text,
  p_expense_date date
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.expenses%rowtype;
  v_amount numeric(12,2);
  v_category uuid;
  v_merchant text;
begin
  select * into v_old from public.expenses where id = p_id for update;
  if not found or not exists (
    select 1 from public.group_members where group_id = v_old.group_id and user_id = auth.uid()
  ) then
    raise exception 'That transaction isn''t in your group' using errcode = 'P0002';
  end if;

  if not exists (select 1 from public.group_members where group_id = v_old.group_id and user_id = p_paid_by) then
    raise exception 'Pick someone in the group' using errcode = '22023';
  end if;

  if v_old.kind = 'income' then
    v_category := null;
  else
    if not exists (
      select 1 from public.categories where id = p_category_id and (group_id is null or group_id = v_old.group_id)
    ) then
      raise exception 'Unknown category' using errcode = '22023';
    end if;
    v_category := p_category_id;
  end if;

  if v_old.source = 'apple_pay' or v_old.debt_grams is not null then
    v_amount := v_old.amount;
  else
    v_amount := round(p_amount, 2);
    if v_amount is null or v_amount <= 0 or v_amount > 1000000 then
      raise exception 'Enter an amount' using errcode = '22023';
    end if;
  end if;

  if p_expense_date is null then
    raise exception 'Pick a date' using errcode = '22023';
  end if;

  update public.expenses
     set category_id = v_category,
         paid_by = p_paid_by,
         amount = v_amount,
         note = nullif(trim(coalesce(p_note, '')), ''),
         expense_date = p_expense_date
   where id = p_id;

  if v_old.source = 'apple_pay' and v_category is distinct from v_old.category_id then
    -- The shop's name as the payment sent it: To review's, else the note it was logged with.
    select i.merchant into v_merchant from public.autolog_inbox i where i.expense_id = p_id limit 1;
    v_merchant := coalesce(v_merchant, nullif(trim(coalesce(v_old.note, '')), ''));
    if v_merchant is not null then
      insert into public.merchant_rules (group_id, merchant_key, merchant, category_id, created_by)
      values (v_old.group_id, public.autolog_merchant_key(v_merchant), v_merchant, v_category, auth.uid())
      on conflict (group_id, merchant_key) do update
        set category_id = excluded.category_id, merchant = excluded.merchant, created_by = excluded.created_by, updated_at = now();
    end if;
  end if;
end;
$$;

revoke execute on function public.update_expense(uuid, uuid, uuid, numeric, text, date) from public, anon;
grant execute on function public.update_expense(uuid, uuid, uuid, numeric, text, date) to authenticated;
