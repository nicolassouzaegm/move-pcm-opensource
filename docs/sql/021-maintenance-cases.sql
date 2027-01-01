begin;
create table public.maintenance_cases(
 id uuid primary key default gen_random_uuid(), equipment_id uuid not null references public.equipment(id), reference text not null check(length(btrim(reference)) between 1 and 120),
 received_at timestamptz not null, subsystem text not null check(subsystem in ('Elétrico','Mecânico','Estrutural','Operação','Segurança','Outros')),
 failure_code text not null check(length(btrim(failure_code)) between 1 and 120), response_target_minutes integer check(response_target_minutes>0), resolution_target_minutes integer check(resolution_target_minutes>0),
 resolved_visit_id uuid references public.visits(id), created_by uuid not null references public.profiles(id), updated_at timestamptz not null default now(), unique(equipment_id,reference)
);
create table public.maintenance_case_visits(case_id uuid not null references public.maintenance_cases(id),visit_id uuid primary key references public.visits(id));
alter table public.maintenance_cases enable row level security;
alter table public.maintenance_case_visits enable row level security;
revoke all on public.maintenance_cases,public.maintenance_case_visits from anon,authenticated;
grant select on public.maintenance_cases,public.maintenance_case_visits to authenticated;
create policy pcm_cases_admin on public.maintenance_cases for select to authenticated using ((select pcm_private.is_admin()));
create policy pcm_case_visits_admin on public.maintenance_case_visits for select to authenticated using ((select pcm_private.is_admin()));
create index pcm_cases_author_idx on public.maintenance_cases(created_by);
create index pcm_cases_resolved_idx on public.maintenance_cases(resolved_visit_id);
create index pcm_cases_equipment_idx on public.maintenance_cases(equipment_id,received_at);
create index pcm_case_visits_case_idx on public.maintenance_case_visits(case_id);
create or replace function pcm_private.save_maintenance_case(p_id uuid,p_equipment uuid,p_reference text,p_received timestamptz,p_subsystem text,p_failure text,p_response integer,p_resolution integer,p_visits uuid[],p_resolved uuid,p_reason text) returns uuid language plpgsql security definer set search_path='' as $$
declare x uuid; oldrow jsonb; old_links uuid[]; n int; latest timestamptz;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if p_received is null or p_received>now() or coalesce(length(btrim(p_reason)),0) not between 1 and 2000 or coalesce(length(btrim(p_reference)),0) not between 1 and 120 or coalesce(length(btrim(p_failure)),0) not between 1 and 120 or p_visits is null or cardinality(p_visits)>1000 then raise exception 'Dados do chamado inválidos';end if;
perform pg_advisory_xact_lock(92001);
if not exists(select 1 from public.equipment where id=p_equipment and active) then raise exception 'Equipamento indisponível';end if;
select count(*),max(v.ended_at) into n,latest from public.visits v join public.service_types s on s.id=v.service_type_id where v.id=any(p_visits) and v.equipment_id=p_equipment and v.status='finalized' and s.name='Manutenção Corretiva' and v.started_at>=p_received;
if n<>cardinality(p_visits) then raise exception 'Atendimento inválido, repetido, anterior ao chamado ou de outro equipamento';end if;
if p_resolved is not null and not exists(select 1 from public.visits where id=p_resolved and id=any(p_visits) and final_state='running' and ended_at=latest) then raise exception 'Resolução exige o último atendimento vinculado com condição Funcionando';end if;
if exists(select 1 from public.maintenance_case_visits where visit_id=any(p_visits) and case_id is distinct from p_id) then raise exception 'Atendimento já vinculado a outro chamado';end if;
if p_id is not null then
 select to_jsonb(c) into oldrow from public.maintenance_cases c where id=p_id and equipment_id=p_equipment for update;
 if not found then raise exception 'Chamado indisponível';end if;
 select coalesce(array_agg(visit_id),'{}') into old_links from public.maintenance_case_visits where case_id=p_id;
 update public.maintenance_cases set reference=btrim(p_reference),received_at=p_received,subsystem=p_subsystem,failure_code=btrim(p_failure),response_target_minutes=p_response,resolution_target_minutes=p_resolution,resolved_visit_id=p_resolved,updated_at=now() where id=p_id returning id into x;
else
 insert into public.maintenance_cases(equipment_id,reference,received_at,subsystem,failure_code,response_target_minutes,resolution_target_minutes,resolved_visit_id,created_by) values(p_equipment,btrim(p_reference),p_received,p_subsystem,btrim(p_failure),p_response,p_resolution,p_resolved,auth.uid()) returning id into x;
end if;
delete from public.maintenance_case_visits where case_id=x;
insert into public.maintenance_case_visits(case_id,visit_id) select x,unnest(p_visits);
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'maintenance_cases',x,case when p_id is null then 'insert' else 'update' end,jsonb_build_object('case',oldrow,'visits',old_links),jsonb_build_object('case',(select to_jsonb(c) from public.maintenance_cases c where id=x),'visits',p_visits),p_reason);
return x;
end $$;
revoke all on function pcm_private.save_maintenance_case(uuid,uuid,text,timestamptz,text,text,integer,integer,uuid[],uuid,text) from public,anon;
grant execute on function pcm_private.save_maintenance_case(uuid,uuid,text,timestamptz,text,text,integer,integer,uuid[],uuid,text) to authenticated;
create or replace function public.pcm_save_maintenance_case(p_id uuid,p_equipment uuid,p_reference text,p_received timestamptz,p_subsystem text,p_failure text,p_response integer,p_resolution integer,p_visits uuid[],p_resolved uuid,p_reason text) returns uuid language sql security invoker set search_path='' as $$select pcm_private.save_maintenance_case(p_id,p_equipment,p_reference,p_received,p_subsystem,p_failure,p_response,p_resolution,p_visits,p_resolved,p_reason)$$;
revoke all on function public.pcm_save_maintenance_case(uuid,uuid,text,timestamptz,text,text,integer,integer,uuid[],uuid,text) from public,anon;
grant execute on function public.pcm_save_maintenance_case(uuid,uuid,text,timestamptz,text,text,integer,integer,uuid[],uuid,text) to authenticated;
create or replace function public.pcm_case_snapshot() returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
return jsonb_build_object('cases',(select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('visit_ids',(select coalesce(jsonb_agg(v.visit_id),'[]') from public.maintenance_case_visits v where v.case_id=c.id))),'[]') from public.maintenance_cases c));
end $$;
revoke all on function public.pcm_case_snapshot() from public,anon;
grant execute on function public.pcm_case_snapshot() to authenticated;
commit;notify pgrst,'reload schema';