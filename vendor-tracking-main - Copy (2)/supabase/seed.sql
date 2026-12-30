-- =====================================================================
-- Demo data (runs on `npx supabase db reset`). Mirrors src/data/mock/seed.ts.
-- Logins (password for all: demo1234):
--   vendor@demo.local   (vendor Vestal)
--   vendor2@demo.local  (vendor Precision Tools)
--   admin@demo.local    (purchase team)
-- All dates are relative to today, so the demo always looks current.
-- =====================================================================

-- ---------- stage types (from the company's Excel) ----------
insert into public.stage_types (name, sequence, is_reminder_stage, reminder_days_before) values
  ('RM (raw material)', 1, false, null),
  ('Pre Machining', 2, false, null),
  ('Heat Treatment', 3, false, null),
  ('Laser Cutting', 4, false, null),
  ('Bending', 5, false, null),
  ('Fitting', 6, false, null),
  ('Milling/Boring', 7, false, null),
  ('Turning', 8, false, null),
  ('SG/CG', 9, false, null),
  ('EDM Process', 10, false, null),
  ('Surface Finish', 11, true, 5),
  ('Inspection', 12, false, null),
  ('Dispatch', 13, false, null);

-- ---------- vendors ----------
insert into public.vendors (id, name, contact_person, phone) values
  ('a0000000-0000-0000-0000-000000000001', 'Vestal', 'Contact person', '+91 00000 00001'),
  ('a0000000-0000-0000-0000-000000000002', 'Precision Tools', 'Contact person', '+91 00000 00002');

-- ---------- login users (local development only) ----------
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, email_change, email_change_token_new, recovery_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
       extensions.crypt('demo1234', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from (values
  ('b0000000-0000-0000-0000-000000000001'::uuid, 'vendor@demo.local'),
  ('b0000000-0000-0000-0000-000000000002'::uuid, 'vendor2@demo.local'),
  ('b0000000-0000-0000-0000-000000000003'::uuid, 'admin@demo.local')
) as u(id, email);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now()
from auth.users where email like '%@demo.local';

insert into public.profiles (id, full_name, role, vendor_id) values
  ('b0000000-0000-0000-0000-000000000001', 'Vestal (vendor)', 'vendor', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'Precision Tools (vendor)', 'vendor', 'a0000000-0000-0000-0000-000000000002'),
  ('b0000000-0000-0000-0000-000000000003', 'Purchase team', 'admin', null);

-- ---------- purchase orders ----------
insert into public.purchase_orders (id, po_number, so_number, vendor_id, part, quantity, po_date, dispatch_date, expected_finish, status, last_update_at) values
  ('c0000000-0000-0000-0000-000000000001', 'PO2627/03437', 'SO2526/01543', 'a0000000-0000-0000-0000-000000000001', '511172001300 GUARD;SOCKET', 2,  current_date - 4,  current_date + 1, current_date + 1, 'in_progress', now() - interval '1 day'),
  ('c0000000-0000-0000-0000-000000000002', 'PO2627/03512', 'SO2526/01560', 'a0000000-0000-0000-0000-000000000001', '740020 COIL HOLDER',        10, current_date - 6,  current_date + 4, current_date + 4, 'in_progress', now() - interval '1 day'),
  ('c0000000-0000-0000-0000-000000000003', 'PO2627/03498', 'SO2526/01555', 'a0000000-0000-0000-0000-000000000001', '512330 SHAFT',              4,  current_date - 9,  current_date + 2, current_date + 2, 'in_progress', now() - interval '5 days'),
  ('c0000000-0000-0000-0000-000000000004', 'PO2627/03530', 'SO2526/01571', 'a0000000-0000-0000-0000-000000000001', '880115 BRACKET',            1,  current_date,      current_date + 8, null,             'new',         null),
  ('c0000000-0000-0000-0000-000000000005', 'PO2627/03401', 'SO2526/01520', 'a0000000-0000-0000-0000-000000000002', '330210 SPINDLE',            6,  current_date - 10, current_date,     current_date,     'in_progress', now()),
  ('c0000000-0000-0000-0000-000000000006', 'PO2627/03388', 'SO2526/01502', 'a0000000-0000-0000-0000-000000000002', '220019 COVER PLATE',        3,  current_date - 15, current_date - 4, current_date - 4, 'completed',   now() - interval '4 days');

-- ---------- stages (helper, removed again at the end) ----------
create function pg_temp.add_stage(p_po uuid, p_pos int, p_type text, p_ps int, p_pe int, p_status text)
returns void language sql as $$
  insert into public.po_stages (po_id, stage_type_id, position, planned_start, planned_end, actual_start, actual_end, status)
  select p_po, t.id, p_pos, current_date + p_ps, current_date + p_pe,
         case when p_status <> 'not_started' then current_date + p_ps end,
         case when p_status = 'completed' then current_date + p_pe end,
         p_status
  from public.stage_types t where t.name = p_type;
$$;

select pg_temp.add_stage('c0000000-0000-0000-0000-000000000001', 1, 'RM (raw material)', -3, -3, 'completed');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000001', 2, 'Laser Cutting',     -2, -2, 'completed');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000001', 3, 'Bending',           -1,  0, 'in_progress');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000001', 4, 'Surface Finish',     0,  1, 'not_started');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000001', 5, 'Inspection',         1,  1, 'not_started');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000001', 6, 'Dispatch',           1,  1, 'not_started');

select pg_temp.add_stage('c0000000-0000-0000-0000-000000000002', 1, 'Pre Machining',  -4, -2, 'completed');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000002', 2, 'Heat Treatment', -1,  1, 'in_progress');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000002', 3, 'Inspection',      2,  3, 'not_started');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000002', 4, 'Dispatch',        4,  4, 'not_started');

select pg_temp.add_stage('c0000000-0000-0000-0000-000000000003', 1, 'Laser Cutting', -7, -6, 'completed');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000003', 2, 'Turning',       -5, -2, 'in_progress');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000003', 3, 'Inspection',     1,  1, 'not_started');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000003', 4, 'Dispatch',       2,  2, 'not_started');

select pg_temp.add_stage('c0000000-0000-0000-0000-000000000004', 1, 'RM (raw material)', 1, 1, 'not_started');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000004', 2, 'Bending',           2, 3, 'not_started');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000004', 3, 'Surface Finish',    4, 5, 'not_started');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000004', 4, 'Dispatch',          8, 8, 'not_started');

select pg_temp.add_stage('c0000000-0000-0000-0000-000000000005', 1, 'Turning',    -8, -5, 'completed');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000005', 2, 'SG/CG',      -4, -1, 'completed');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000005', 3, 'Inspection',  0,  0, 'in_progress');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000005', 4, 'Dispatch',    0,  0, 'not_started');

select pg_temp.add_stage('c0000000-0000-0000-0000-000000000006', 1, 'Laser Cutting', -12, -11, 'completed');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000006', 2, 'Bending',       -10,  -8, 'completed');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000006', 3, 'Inspection',     -5,  -5, 'completed');
select pg_temp.add_stage('c0000000-0000-0000-0000-000000000006', 4, 'Dispatch',       -4,  -4, 'completed');

-- ---------- a few progress updates (without files) ----------
insert into public.stage_updates (po_stage_id, created_by, comment, is_completion, created_at)
select s.id, 'b0000000-0000-0000-0000-000000000001', x.comment, x.done, now() - x.ago
from (values
  (1, 'Material received',                     true,  interval '3 days'),
  (2, 'Cut, ready for bending',                true,  interval '2 days'),
  (3, 'First piece bent, second in progress',  false, interval '1 day')
) as x(pos, comment, done, ago)
join public.po_stages s on s.po_id = 'c0000000-0000-0000-0000-000000000001' and s.position = x.pos;

-- ---------- one changed expected date ----------
insert into public.date_changes (po_id, old_date, new_date, reason, changed_by, changed_at) values
  ('c0000000-0000-0000-0000-000000000003', current_date - 1, current_date + 2, 'Raw material arrived late',
   'b0000000-0000-0000-0000-000000000001', now() - interval '3 days');
