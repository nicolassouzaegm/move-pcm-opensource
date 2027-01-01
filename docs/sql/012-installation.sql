begin;
create function pcm_private.finish_installation(v uuid,e uuid,s timestamptz,f timestamptz,operation text,work text,st text,notes text) returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); eq public.equipment%rowtype; svc uuid; d date; k uuid; pl uuid; cy uuid;
begin
if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' or operation is null or operation not in ('installation','dismantling') or coalesce(trim(work),'')='' then raise exception 'Dados inválidos'; end if;
if operation='installation' and (st is null or st not in ('running','running_pending','stopped') or (st<>'running' and coalesce(trim(notes),'')='')) then raise exception 'Condição inválida'; end if;
perform pg_advisory_xact_lock(90301);
select * into eq from public.equipment where id=e and active for update;
if not found or not exists(select 1 from public.equipment_types where id=eq.type_id and mobile) then raise exception 'Equipamento móvel indisponível'; end if;
select id into svc from public.service_types where name=case when operation='installation' then 'Instalação' else 'Desmontagem' end and active;
if svc is null then raise exception 'Tipo de serviço indisponível'; end if;
if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and service_type_id=svc and status='finalized') then return v; end if;
if exists(select 1 from public.visits where equipment_id=e and status='finalized' and ended_at>f) then raise exception 'Atendimento posterior existente'; end if;
if operation='installation' and eq.installation_status='installed' or operation='dismantling' and eq.installation_status='dismantled' then raise exception 'Estado de montagem incompatível'; end if;
d:=(f at time zone 'America/Sao_Paulo')::date;
if operation='dismantling' then
update public.scheduled_occurrences set status='cycle_closed' where status='open' and cycle_id in (select id from public.maintenance_cycles where equipment_id=e and ended_at is null);
update public.maintenance_cycles set ended_at=f,end_reason='Desmontagem' where equipment_id=e and ended_at is null;
update public.equipment set installation_status='dismantled',operational_status='unknown' where id=e;
else
if exists(select 1 from public.maintenance_cycles where equipment_id=e and ended_at is null) then raise exception 'Ciclo anterior ainda aberto'; end if;
update public.equipment set installation_status='installed',operational_status=st where id=e;
select id into k from public.contracts where equipment_id=e and client_id=eq.client_id and active and starts_on<=d and (ends_on is null or ends_on>=d);
select id into pl from public.plan_versions where type_id=eq.type_id and status='published' order by version desc limit 1;
if k is not null and pl is not null then
insert into public.maintenance_cycles(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date) values(e,eq.type_id,k,pl,(date_trunc('month',d)+interval '1 month')::date,'installation',d) returning id into cy;
end if;
end if;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,description,pending_description) values(v,e,eq.client_id,a,svc,'finalized',s,f,eq.operational_status,case when operation='dismantling' then 'unknown' else st end,work,notes);
if operation='dismantling' then update public.downtime_events set ended_at=f,closing_visit_id=v where equipment_id=e and ended_at is null; end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'visits',v,'insert',jsonb_build_object('operation',operation,'equipment_id',e,'cycle_id',cy));
return v;
end $$;
insert into public.service_types(name,kind,active) select 'Desmontagem','dismantling',true where not exists(select 1 from public.service_types where name='Desmontagem');
revoke all on function pcm_private.finish_installation(uuid,uuid,timestamptz,timestamptz,text,text,text,text) from public,anon,authenticated;
grant execute on function pcm_private.finish_installation(uuid,uuid,timestamptz,timestamptz,text,text,text,text) to authenticated;
create function public.pcm_finish_installation(v uuid,e uuid,s timestamptz,f timestamptz,operation text,work text,st text,notes text) returns uuid language sql security invoker set search_path='' as $$ select pcm_private.finish_installation(v,e,s,f,operation,work,st,notes) $$;
revoke all on function public.pcm_finish_installation(uuid,uuid,timestamptz,timestamptz,text,text,text,text) from public,anon,authenticated;
grant execute on function public.pcm_finish_installation(uuid,uuid,timestamptz,timestamptz,text,text,text,text) to authenticated;
commit;