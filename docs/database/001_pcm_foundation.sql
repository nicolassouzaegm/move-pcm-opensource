begin;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete restrict,
 name text not null check (btrim(name)<>''),
 role text not null check (role in ('admin','technician')),
 active boolean not null default true,
 auvo_id text unique,
 created_at timestamptz not null default now()
);
create table public.clients (
 id uuid primary key default gen_random_uuid(),
 auvo_id text not null unique, name text not null,
 active boolean not null default true, synced_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.equipment_types (
 id uuid primary key default gen_random_uuid(),
 auvo_id text unique, name text not null unique,
 mobile boolean not null default false
);
create table public.equipment (
 id uuid primary key default gen_random_uuid(),
 auvo_id text not null unique, client_id uuid not null references public.clients(id),
 type_id uuid not null references public.equipment_types(id),
 name text not null, asset_code text, active boolean not null default true,
 installation_status text not null default 'unknown' check(installation_status in ('unknown','installed','dismantled','inactive')),
 operational_status text not null default 'unknown' check(operational_status in ('unknown','running','running_pending','stopped','planned_outage')),
 synced_at timestamptz, created_at timestamptz not null default now(),
 unique(id,type_id)
);
create table public.equipment_client_history (
 id uuid primary key default gen_random_uuid(),
 equipment_id uuid not null references public.equipment(id),
 client_id uuid not null references public.clients(id),
 valid_from timestamptz not null, valid_until timestamptz,
 check(valid_until is null or valid_until>valid_from)
);
create unique index equipment_one_current_client on public.equipment_client_history(equipment_id) where valid_until is null;
create table public.contracts (
 id uuid primary key default gen_random_uuid(),
 equipment_id uuid not null references public.equipment(id),
 client_id uuid not null references public.clients(id),
 starts_on date not null, ends_on date,
 active boolean not null default true,
 check(ends_on is null or ends_on>=starts_on), unique(id,equipment_id)
);
create unique index equipment_one_active_contract on public.contracts(equipment_id) where active;
create table public.plan_versions (
 id uuid primary key default gen_random_uuid(),
 type_id uuid not null references public.equipment_types(id),
 version integer not null check(version>0), title text not null,
 status text not null default 'draft' check(status in ('draft','published','retired')),
 created_at timestamptz not null default now(), unique(type_id,version), unique(id,type_id)
);
create table public.plan_items (
 id uuid primary key default gen_random_uuid(),
 plan_version_id uuid not null references public.plan_versions(id),
 code text not null, description text not null check(btrim(description)<>''),
 interval_months integer not null check(interval_months>0),
 sort_order integer not null default 0,
 unique(plan_version_id,code), unique(id,plan_version_id)
);
create table public.maintenance_cycles (
 id uuid primary key default gen_random_uuid(),
 equipment_id uuid not null, type_id uuid not null,
 contract_id uuid not null, plan_version_id uuid not null,
 first_competence date not null check(extract(day from first_competence)=1),
 trigger_kind text not null check(trigger_kind in ('new_contract','installation')),
 trigger_date date not null,
 ended_at timestamptz, end_reason text,
 created_at timestamptz not null default now(),
 foreign key(equipment_id,type_id) references public.equipment(id,type_id),
 foreign key(contract_id,equipment_id) references public.contracts(id,equipment_id),
 foreign key(plan_version_id,type_id) references public.plan_versions(id,type_id),
 check(trigger_kind<>'installation' or first_competence=(date_trunc('month',trigger_date::timestamp)+interval '1 month')::date),
 check(ended_at is null or nullif(btrim(end_reason),'') is not null),
 unique(id,plan_version_id), unique(id,equipment_id)
);
create unique index equipment_one_open_cycle on public.maintenance_cycles(equipment_id) where ended_at is null;
create table public.service_types (
 id uuid primary key default gen_random_uuid(),
 auvo_id text unique, name text not null unique,
 kind text not null check(kind in ('preventive','corrective','installation','dismantling','other')),
 active boolean not null default true
);
create table public.visits (
 id uuid primary key default gen_random_uuid(),
 equipment_id uuid not null references public.equipment(id),
 client_id uuid not null references public.clients(id),
 technician_id uuid not null references public.profiles(id),
 service_type_id uuid not null references public.service_types(id),
 cycle_id uuid, competence date,
 status text not null default 'draft' check(status in ('draft','finalized','void')),
 started_at timestamptz, ended_at timestamptz,
 initial_state text check(initial_state in ('running','running_pending','stopped','planned_outage','unknown')),
 final_state text check(final_state in ('running','running_pending','stopped','planned_outage','unknown')),
 description text, fault_description text, pending_description text,
 parts_used text, parts_required text,
 signature_path text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 revision integer not null default 1 check(revision>0),
 foreign key(cycle_id,equipment_id) references public.maintenance_cycles(id,equipment_id),
 check((cycle_id is null)=(competence is null)),
 check(competence is null or extract(day from competence)=1),
 check(ended_at is null or (started_at is not null and ended_at>=started_at)),
 check(status<>'finalized' or (started_at is not null and ended_at is not null and final_state is not null)),
 check(status<>'finalized' or final_state not in ('running_pending','stopped') or nullif(btrim(pending_description),'') is not null),
 unique(id,equipment_id), unique(id,cycle_id)
);
create table public.scheduled_occurrences (
 id uuid primary key default gen_random_uuid(),
 cycle_id uuid not null, plan_version_id uuid not null, item_id uuid not null,
 competence date not null check(extract(day from competence)=1),
 due_on date generated always as ((competence + interval '1 month')::date-1) stored,
 status text not null default 'open' check(status in ('open','completed','cycle_closed')),
 completed_at timestamptz, completed_visit_id uuid,
 foreign key(cycle_id,plan_version_id) references public.maintenance_cycles(id,plan_version_id),
 foreign key(item_id,plan_version_id) references public.plan_items(id,plan_version_id),
 foreign key(completed_visit_id,cycle_id) references public.visits(id,cycle_id),
 check(status<>'completed' or (completed_at is not null and completed_visit_id is not null)),
 unique(cycle_id,item_id,competence), unique(id,cycle_id)
);
create table public.visit_item_results (
 id uuid primary key default gen_random_uuid(),
 visit_id uuid not null, occurrence_id uuid not null, cycle_id uuid not null,
 result text not null check(result in ('done','not_done')),
 reason text, recorded_at timestamptz not null default now(),
 foreign key(visit_id,cycle_id) references public.visits(id,cycle_id),
 foreign key(occurrence_id,cycle_id) references public.scheduled_occurrences(id,cycle_id),
 check(result<>'not_done' or nullif(btrim(reason),'') is not null),
 unique(visit_id,occurrence_id)
);
create table public.technical_pending (
 id uuid primary key default gen_random_uuid(),
 equipment_id uuid not null references public.equipment(id),
 origin_visit_id uuid not null, resolved_visit_id uuid,
 description text not null check(btrim(description)<>''),
 parts_required text, safety_blocking boolean,
 status text not null default 'open' check(status in ('open','in_progress','resolved')),
 opened_at timestamptz not null default now(), resolved_at timestamptz,
 foreign key(origin_visit_id,equipment_id) references public.visits(id,equipment_id),
 foreign key(resolved_visit_id,equipment_id) references public.visits(id,equipment_id),
 check(status<>'resolved' or resolved_at is not null),
 check(resolved_at is null or resolved_at>=opened_at)
);
create table public.downtime_events (
 id uuid primary key default gen_random_uuid(),
 equipment_id uuid not null references public.equipment(id),
 opening_visit_id uuid not null, closing_visit_id uuid,
 started_at timestamptz not null, ended_at timestamptz,
 foreign key(opening_visit_id,equipment_id) references public.visits(id,equipment_id),
 foreign key(closing_visit_id,equipment_id) references public.visits(id,equipment_id),
 check((ended_at is null)=(closing_visit_id is null)),
 check(ended_at is null or ended_at>=started_at)
);
create unique index equipment_one_open_downtime on public.downtime_events(equipment_id) where ended_at is null;
create table public.attachments (
 id uuid primary key default gen_random_uuid(),
 visit_id uuid not null references public.visits(id),
 kind text not null check(kind in ('photo','signature')),
 storage_path text not null unique, mime_type text not null,
 created_at timestamptz not null default now()
);
create table public.audit_events (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid references public.profiles(id),
 entity_type text not null, entity_id uuid not null, action text not null,
 old_values jsonb, new_values jsonb, reason text,
 created_at timestamptz not null default now()
);
create table public.integration_outbox (
 id uuid primary key default gen_random_uuid(),
 visit_id uuid not null references public.visits(id),
 external_id text not null unique, auvo_task_id text unique,
 status text not null default 'pending' check(status in ('pending','processing','sent','failed')),
 desired_revision integer not null default 1 check(desired_revision>0),
 sent_revision integer not null default 0 check(sent_revision>=0 and sent_revision<=desired_revision),
 attempts integer not null default 0 check(attempts>=0),
 next_attempt_at timestamptz not null default now(), last_error text,
 created_at timestamptz not null default now(), unique(visit_id)
);
create index equipment_client_idx on public.equipment(client_id);
create index equipment_type_idx on public.equipment(type_id);
create index history_client_idx on public.equipment_client_history(client_id);
create index contracts_client_idx on public.contracts(client_id);
create index cycles_contract_idx on public.maintenance_cycles(contract_id,equipment_id);
create index cycles_plan_idx on public.maintenance_cycles(plan_version_id,type_id);
create index visits_equipment_time_idx on public.visits(equipment_id,started_at);
create index visits_client_idx on public.visits(client_id);
create index visits_technician_idx on public.visits(technician_id);
create index visits_type_idx on public.visits(service_type_id);
create index visits_cycle_idx on public.visits(cycle_id,equipment_id);
create index occurrence_item_idx on public.scheduled_occurrences(item_id,plan_version_id);
create index occurrence_cycle_plan_idx on public.scheduled_occurrences(cycle_id,plan_version_id);
create index occurrence_visit_idx on public.scheduled_occurrences(completed_visit_id,cycle_id);
create index results_occurrence_idx on public.visit_item_results(occurrence_id,cycle_id);
create index results_visit_cycle_idx on public.visit_item_results(visit_id,cycle_id);
create index pending_equipment_idx on public.technical_pending(equipment_id,status);
create index pending_origin_idx on public.technical_pending(origin_visit_id,equipment_id);
create index pending_resolved_idx on public.technical_pending(resolved_visit_id,equipment_id);
create index downtime_opening_idx on public.downtime_events(opening_visit_id,equipment_id);
create index downtime_closing_idx on public.downtime_events(closing_visit_id,equipment_id);
create index downtime_equipment_idx on public.downtime_events(equipment_id,started_at);
create index attachments_visit_idx on public.attachments(visit_id);
create index audit_actor_idx on public.audit_events(actor_id);
create index audit_entity_idx on public.audit_events(entity_type,entity_id,created_at);
create index outbox_retry_idx on public.integration_outbox(status,next_attempt_at);
-- Default deny: no direct browser writes until transactional service endpoints are implemented.
do $$
declare t text;
begin
 foreach t in array array['profiles','clients','equipment_types','equipment','equipment_client_history','contracts','plan_versions','plan_items','maintenance_cycles','service_types','visits','scheduled_occurrences','visit_item_results','technical_pending','downtime_events','attachments','audit_events','integration_outbox'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on table public.%I from public, anon, authenticated',t);
   execute format('grant select,insert,update,delete on table public.%I to service_role',t);
 end loop;
end $$;
grant select on public.profiles to authenticated;
create policy profile_self_read on public.profiles for select to authenticated using (id=(select auth.uid()));
do $$
declare t text;
begin
 foreach t in array array['clients','equipment_types','equipment','equipment_client_history','plan_versions','plan_items','maintenance_cycles','service_types','scheduled_occurrences','visit_item_results','technical_pending','downtime_events'] loop
   execute format('grant select on table public.%I to authenticated',t);
   execute format('create policy active_staff_read on public.%I for select to authenticated using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active))',t);
 end loop;
 foreach t in array array['contracts','audit_events','integration_outbox'] loop
   execute format('grant select on table public.%I to authenticated',t);
   execute format('create policy admin_read on public.%I for select to authenticated using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role=''admin''))',t);
 end loop;
end $$;
grant select on public.visits,public.attachments to authenticated;
create policy visits_read on public.visits for select to authenticated using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and (p.role='admin' or p.id=technician_id)));
create policy attachments_read on public.attachments for select to authenticated using (exists(select 1 from public.visits v where v.id=visit_id));
commit;