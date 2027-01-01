create table public.historical_attendances (
id uuid primary key default gen_random_uuid(),
auvo_task_id text not null unique references public.auvo_historical_tasks(auvo_task_id),
client_id uuid not null references public.clients(id),
attendance_date date not null,
started_at timestamptz, ended_at timestamptz,
no_equipment_reason text,
review_payload jsonb not null check(jsonb_typeof(review_payload)='object'),
created_at timestamptz not null default now(),
check(ended_at is null or (started_at is not null and ended_at >= started_at))
);
create table public.historical_attendance_equipment (
attendance_id uuid not null references public.historical_attendances(id) on delete cascade,
equipment_id uuid not null references public.equipment(id),
primary key(attendance_id,equipment_id));
create table public.historical_attendance_executors (
attendance_id uuid not null references public.historical_attendances(id) on delete cascade,
profile_id uuid not null references public.profiles(id),
primary key(attendance_id,profile_id));
create table public.historical_attendance_activities (
attendance_id uuid not null references public.historical_attendances(id) on delete cascade,
service_type_id uuid not null references public.service_types(id),
primary key(attendance_id,service_type_id));
do $$ declare t text; begin foreach t in array array['historical_attendances','historical_attendance_equipment','historical_attendance_executors','historical_attendance_activities'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from anon, authenticated',t);
execute format('grant select on public.%I to authenticated',t);
execute format('create policy historical_admin_read on public.%I for select to authenticated using (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role=''admin''))',t);
end loop; end $$;