-- =====================================================================
-- Vendor Tracking App: initial schema
-- Tables, access rules (Row Level Security), stage logic, storage, realtime.
-- Business rules (stage order, locked dates, proof required) are enforced
-- here, so no app bug can break them.
-- =====================================================================

-- ---------- tables ----------
create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_person text,
  phone text
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('vendor', 'admin')),
  vendor_id uuid references public.vendors(id)
);

create table public.stage_types (
  id serial primary key,
  name text not null unique,
  sequence int not null,
  is_reminder_stage boolean not null default false,
  reminder_days_before int
);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null unique,
  so_number text not null,
  vendor_id uuid not null references public.vendors(id),
  part text not null,
  quantity int not null check (quantity > 0),
  po_date date not null default current_date,
  dispatch_date date not null,            -- set by company
  expected_finish date,                   -- promised by vendor
  status text not null default 'new' check (status in ('new', 'accepted', 'in_progress', 'completed')),
  last_update_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.po_stages (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  stage_type_id int not null references public.stage_types(id),
  position int not null,
  planned_start date,
  planned_end date,
  actual_start date,                      -- locked once set
  actual_end date,                        -- locked once set
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  unique (po_id, position)
);

create table public.stage_updates (
  id uuid primary key default gen_random_uuid(),
  po_stage_id uuid not null references public.po_stages(id) on delete cascade,
  created_by uuid references auth.users(id),
  comment text,
  is_completion boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.media (
  id uuid primary key default gen_random_uuid(),
  update_id uuid not null references public.stage_updates(id) on delete cascade,
  storage_path text not null,
  kind text not null check (kind in ('photo', 'video')),
  taken_at timestamptz not null default now()
);

create table public.date_changes (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  old_date date,
  new_date date not null,
  reason text not null,
  changed_by uuid references auth.users(id),
  changed_at timestamptz not null default now()
);

create index on public.purchase_orders (vendor_id);
create index on public.po_stages (po_id);
create index on public.stage_updates (po_stage_id);
create index on public.media (update_id);
create index on public.date_changes (po_id);

-- ---------- helper functions for access rules ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_vendor_id() returns uuid
language sql stable security definer set search_path = public as $$
  select vendor_id from profiles where id = auth.uid();
$$;

create or replace function public.can_see_po(p_po uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or exists (select 1 from purchase_orders where id = p_po and vendor_id = public.my_vendor_id());
$$;

-- ---------- Row Level Security ----------
alter table public.vendors         enable row level security;
alter table public.profiles        enable row level security;
alter table public.stage_types     enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.po_stages       enable row level security;
alter table public.stage_updates   enable row level security;
alter table public.media           enable row level security;
alter table public.date_changes    enable row level security;

-- read rules: vendors see only their own data, admins see everything
create policy "read vendors"  on public.vendors  for select to authenticated using (public.is_admin() or id = public.my_vendor_id());
create policy "read profiles" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "read stage types" on public.stage_types for select to authenticated using (true);
create policy "read purchase orders" on public.purchase_orders for select to authenticated using (public.is_admin() or vendor_id = public.my_vendor_id());
create policy "read stages"  on public.po_stages for select to authenticated using (public.can_see_po(po_id));
create policy "read updates" on public.stage_updates for select to authenticated
  using (exists (select 1 from public.po_stages s where s.id = po_stage_id and public.can_see_po(s.po_id)));
create policy "read media" on public.media for select to authenticated
  using (exists (select 1 from public.stage_updates u join public.po_stages s on s.id = u.po_stage_id
                 where u.id = update_id and public.can_see_po(s.po_id)));
create policy "read date changes" on public.date_changes for select to authenticated using (public.can_see_po(po_id));

-- write rules: admins may manage orders directly (e.g. later Excel import);
-- vendors change data ONLY through the functions below.
create policy "admin writes orders" on public.purchase_orders for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin writes stages" on public.po_stages       for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin writes vendors" on public.vendors        for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- stage logic (called by the app via RPC) ----------
-- Errors are raised with the same codes as the data interface (DataErrorCode).

create or replace function public._load_vendor_stage(p_stage_id uuid)
returns public.po_stages
language plpgsql stable security definer set search_path = public as $$
declare
  s po_stages;
  po purchase_orders;
begin
  select * into s from po_stages where id = p_stage_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into po from purchase_orders where id = s.po_id;
  if po.vendor_id is distinct from my_vendor_id() then raise exception 'NOT_ALLOWED'; end if;
  if po.status = 'new' then raise exception 'NOT_ALLOWED'; end if;
  return s;
end $$;

create or replace function public.accept_job(p_po_id uuid, p_expected_finish date)
returns void language plpgsql security definer set search_path = public as $$
declare po purchase_orders;
begin
  select * into po from purchase_orders where id = p_po_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if po.vendor_id is distinct from my_vendor_id() then raise exception 'NOT_ALLOWED'; end if;
  if po.status <> 'new' then raise exception 'DATE_LOCKED'; end if;
  update purchase_orders set status = 'accepted', expected_finish = p_expected_finish, last_update_at = now() where id = p_po_id;
end $$;

create or replace function public.start_stage(p_stage_id uuid, p_start_date date)
returns void language plpgsql security definer set search_path = public as $$
declare s po_stages;
begin
  s := _load_vendor_stage(p_stage_id);
  if s.status <> 'not_started' then raise exception 'DATE_LOCKED'; end if;
  if exists (select 1 from po_stages
             where po_id = s.po_id
               and ((position < s.position and status <> 'completed') or status = 'in_progress')) then
    raise exception 'STAGE_OUT_OF_ORDER';
  end if;
  update po_stages set status = 'in_progress', actual_start = p_start_date where id = p_stage_id;
  update purchase_orders set status = 'in_progress', last_update_at = now() where id = s.po_id;
end $$;

create or replace function public.add_progress_update(p_stage_id uuid, p_comment text, p_media jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  s po_stages;
  v_update uuid;
begin
  s := _load_vendor_stage(p_stage_id);
  if s.status <> 'in_progress' then raise exception 'STAGE_NOT_RUNNING'; end if;
  insert into stage_updates (po_stage_id, created_by, comment, is_completion)
    values (p_stage_id, auth.uid(), p_comment, false) returning id into v_update;
  insert into media (update_id, storage_path, kind)
    select v_update, m->>'path', m->>'kind' from jsonb_array_elements(coalesce(p_media, '[]'::jsonb)) m;
  update purchase_orders set last_update_at = now() where id = s.po_id;
end $$;

create or replace function public.complete_stage(p_stage_id uuid, p_end_date date, p_comment text, p_media jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  s po_stages;
  v_update uuid;
begin
  s := _load_vendor_stage(p_stage_id);
  if s.status <> 'in_progress' then raise exception 'STAGE_NOT_RUNNING'; end if;
  if p_media is null or jsonb_array_length(p_media) = 0 then raise exception 'PROOF_MISSING'; end if;
  if s.actual_start is not null and p_end_date < s.actual_start then raise exception 'INVALID_DATE'; end if;

  update po_stages set status = 'completed', actual_end = p_end_date where id = p_stage_id;
  insert into stage_updates (po_stage_id, created_by, comment, is_completion)
    values (p_stage_id, auth.uid(), p_comment, true) returning id into v_update;
  insert into media (update_id, storage_path, kind)
    select v_update, m->>'path', m->>'kind' from jsonb_array_elements(p_media) m;

  update purchase_orders
     set last_update_at = now(),
         status = case when exists (select 1 from po_stages where po_id = s.po_id and status <> 'completed')
                       then status else 'completed' end
   where id = s.po_id;
end $$;

create or replace function public.change_expected_date(p_po_id uuid, p_new_date date, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare po purchase_orders;
begin
  select * into po from purchase_orders where id = p_po_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if po.vendor_id is distinct from my_vendor_id() then raise exception 'NOT_ALLOWED'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'INVALID_DATE'; end if;
  insert into date_changes (po_id, old_date, new_date, reason, changed_by)
    values (p_po_id, coalesce(po.expected_finish, po.dispatch_date), p_new_date, p_reason, auth.uid());
  update purchase_orders set expected_finish = p_new_date, last_update_at = now() where id = p_po_id;
end $$;

revoke execute on function public._load_vendor_stage(uuid) from public, anon, authenticated;
grant execute on function public.accept_job(uuid, date) to authenticated;
grant execute on function public.start_stage(uuid, date) to authenticated;
grant execute on function public.add_progress_update(uuid, text, jsonb) to authenticated;
grant execute on function public.complete_stage(uuid, date, text, jsonb) to authenticated;
grant execute on function public.change_expected_date(uuid, date, text) to authenticated;

-- ---------- file storage for proof photos / videos ----------
insert into storage.buckets (id, name, public)
values ('proof', 'proof', true)
on conflict (id) do nothing;

create policy "upload proof" on storage.objects for insert to authenticated with check (bucket_id = 'proof');
create policy "read proof"   on storage.objects for select using (bucket_id = 'proof');

-- ---------- live updates for the admin dashboard ----------
alter publication supabase_realtime add table public.purchase_orders, public.po_stages, public.stage_updates;
