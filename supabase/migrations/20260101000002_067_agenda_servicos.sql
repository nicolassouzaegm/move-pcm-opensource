set check_function_bodies=off;
CREATE OR REPLACE FUNCTION pcm_private.check_visit_times(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); hit record;
begin
if not exists(select 1 from public.profiles where id=a and active) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' then raise exception 'Pendência: confira os horários de início e término; o término não pode estar no futuro.'; end if;
if e is null then
 if not pcm_private.is_admin() then raise exception 'Somente gestão pode lançar sem equipamento'; end if;
else
perform 1 from public.equipment where id=e and active for update;
if not found then raise exception 'Pendência: equipamento indisponível.'; end if;
if not exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and status='finalized') and (select coalesce(auvo_id like 'PCM-TEST-%',false) from public.equipment where id=e) is distinct from (a in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002')) then raise exception 'Pendência: conta de homologação deve usar equipamento fictício; conta real deve usar equipamento real.';end if;
end if;
perform pg_advisory_xact_lock(hashtextextended(a::text,91713));
select x.started_at,x.ended_at into hit from public.visits x where x.technician_id=a and x.id<>v and x.status='finalized' and x.started_at<f and x.ended_at>s order by x.started_at limit 1;
if found then raise exception 'Pendência: você já tem atendimento entre % e %. Confira os horários reais.',to_char(hit.started_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'),to_char(hit.ended_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'); end if;
end $function$;

CREATE OR REPLACE FUNCTION pcm_private.visit_operational_effects()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if new.status<>'finalized' or new.final_state is null or new.final_state not in ('running','running_pending','stopped') then return new;end if;
if new.started_at is null or new.ended_at is null or new.ended_at<=new.started_at then raise exception 'Horários inválidos';end if;
perform 1 from public.equipment where id=new.equipment_id for update;
if exists(select 1 from public.visits v where v.equipment_id=new.equipment_id and v.id<>new.id and v.status='finalized' and v.ended_at>new.ended_at) then return new;end if;
if new.final_state='stopped' then
if not exists(select 1 from public.downtime_events where equipment_id=new.equipment_id and ended_at is null) then
insert into public.downtime_events(equipment_id,opening_visit_id,started_at) values(new.equipment_id,new.id,case when exists(select 1 from public.service_types s where s.id=new.service_type_id and (s.kind='preventive' or s.name in ('Manutenção Preventiva mensal','Manutenção Preventiva avulsa','Ascensão'))) then new.ended_at else new.started_at end);
end if;
else update public.downtime_events set ended_at=new.ended_at,closing_visit_id=new.id where equipment_id=new.equipment_id and ended_at is null;end if;
if new.final_state in ('running_pending','stopped') or coalesce(btrim(new.parts_required),'')<>'' then
if coalesce(btrim(new.pending_description),btrim(new.description),'')='' then raise exception 'Descreva a pendência técnica';end if;
insert into public.technical_pending(equipment_id,origin_visit_id,description,parts_required,safety_blocking,opened_at) values(new.equipment_id,new.id,coalesce(nullif(btrim(new.pending_description),''),new.description),new.parts_required,null,new.ended_at);
end if;return new;
end $function$;

CREATE OR REPLACE FUNCTION pcm_private.finish_installation(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, operation text, work text, st text, notes text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
if exists(select 1 from public.visits where equipment_id=e and status='finalized' and ended_at>f) then
 -- Histórico não reabre nem encerra ciclos atuais.
 null;
else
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
end if;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,description,pending_description) values(v,e,eq.client_id,a,svc,'finalized',s,f,eq.operational_status,case when operation='dismantling' then 'unknown' else st end,work,notes);
if operation='dismantling' and not exists(select 1 from public.visits where equipment_id=e and ended_at>f and status='finalized') then update public.downtime_events set ended_at=f,closing_visit_id=v where equipment_id=e and ended_at is null; end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'visits',v,'insert',jsonb_build_object('operation',operation,'equipment_id',e,'cycle_id',cy));
return v;
end $function$;

CREATE OR REPLACE FUNCTION pcm_private.finish_installation_signed(v uuid, e uuid, s timestamp with time zone, f timestamp with time zone, operation text, work text, st text, notes text, expected_client uuid, sig text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); eq public.equipment%rowtype; svc uuid; d date; k uuid; pl uuid; cy uuid;
begin
if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' or operation is null or operation not in ('installation','dismantling') or coalesce(trim(work),'')='' then raise exception 'Dados inválidos'; end if;
if operation='installation' and coalesce(nullif(current_setting('pcm.service_status',true),''),'completed')='completed' and (st is null or st not in ('running','running_pending','stopped') or (st<>'running' and coalesce(trim(notes),'')='')) then raise exception 'Condição inválida'; end if;
perform pg_advisory_xact_lock(90301);
if pcm_private.check_visit_context(v,e,expected_client) then perform pcm_private.check_visit_times(v,e,s,f);end if;
select * into eq from public.equipment where id=e and active for update;
if not found or not exists(select 1 from public.equipment_types where id=eq.type_id and mobile) then raise exception 'Equipamento móvel indisponível'; end if;
select id into svc from public.service_types where name=case when operation='installation' then 'Instalação' else 'Desmontagem' end and active;
if svc is null then raise exception 'Tipo de serviço indisponível'; end if;
if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and service_type_id=svc and status='finalized') then
 if not exists(select 1 from public.visits where id=v and signature_path is not distinct from sig) then raise exception 'Assinatura divergente no reenvio';end if;
 return v;
end if;
if sig is not null and (sig not like a::text||'/'||v::text||'/%' or not exists(select 1 from storage.objects where bucket_id='pcm-attachments' and name=sig and metadata->>'mimetype'='image/png')) then raise exception 'Assinatura inválida';end if;
if exists(select 1 from public.visits where equipment_id=e and status='finalized' and ended_at>f) then
 -- Histórico não reabre nem encerra ciclos atuais.
 null;
else
if operation='installation' and eq.installation_status='installed' or operation='dismantling' and eq.installation_status='dismantled' then raise exception 'Estado de montagem incompatível'; end if;
d:=(f at time zone 'America/Sao_Paulo')::date;
if coalesce(nullif(current_setting('pcm.service_status',true),''),'completed')<>'completed' then null;
elsif operation='dismantling' then
update public.scheduled_occurrences set status='cycle_closed' where status='open' and cycle_id in (select id from public.maintenance_cycles where equipment_id=e and ended_at is null);
update public.maintenance_cycles set ended_at=f,end_reason='Desmontagem' where equipment_id=e and ended_at is null;
update public.equipment set installation_status='dismantled',operational_status='unknown' where id=e;
else
update public.scheduled_occurrences set status='cycle_closed' where status='open' and cycle_id in (select id from public.maintenance_cycles where equipment_id=e and ended_at is null); update public.maintenance_cycles set ended_at=f,end_reason='Nova montagem' where equipment_id=e and ended_at is null;
update public.equipment set installation_status='installed',operational_status=st where id=e;
select id into k from public.contracts where equipment_id=e and client_id=eq.client_id and active and starts_on<=d and (ends_on is null or ends_on>=d);
select id into pl from public.plan_versions where type_id=eq.type_id and status='published' order by version desc limit 1;
if k is not null and pl is not null then
insert into public.maintenance_cycles(equipment_id,type_id,contract_id,plan_version_id,first_competence,trigger_kind,trigger_date) values(e,eq.type_id,k,pl,(date_trunc('month',d)+interval '1 month')::date,'installation',d) returning id into cy;
end if;
end if;
end if;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,description,pending_description,signature_path) values(v,e,eq.client_id,a,svc,'finalized',s,f,eq.operational_status,case when operation='dismantling' then 'unknown' else st end,work,notes,sig);
if sig is not null then insert into public.attachments(visit_id,kind,storage_path,mime_type) values(v,'signature',sig,'image/png');end if;
if operation='dismantling' and coalesce(nullif(current_setting('pcm.service_status',true),''),'completed')='completed' and not exists(select 1 from public.visits where equipment_id=e and ended_at>f and status='finalized') then update public.downtime_events set ended_at=f,closing_visit_id=v where equipment_id=e and ended_at is null; end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'visits',v,'insert',jsonb_build_object('operation',operation,'equipment_id',e,'cycle_id',cy));
return v;
end $function$;

-- Mantenha os demais efeitos e validações das rotinas instaladas.
do $$
declare fn record; patched text;
begin
 for fn in select proname,pg_get_functiondef(oid) as body from pg_proc
 where pronamespace='pcm_private'::regnamespace and proname in ('finish_other','finish_corrective','pcm_finish_preventive') loop
  patched:=replace(fn.body,'update public.equipment set operational_status=st where id=e;',
    'update public.equipment set operational_status=st where id=e and not exists(select 1 from public.visits where equipment_id=e and status=''finalized'' and ended_at>f);');
  patched:=replace(patched,'update public.equipment set operational_status=p_state where id=eq.id;',
    'update public.equipment set operational_status=p_state where id=eq.id and not exists(select 1 from public.visits where equipment_id=eq.id and status=''finalized'' and ended_at>p_end);');
  if patched=fn.body and position('and not exists(select 1 from public.visits where equipment_id=' in patched)=0 then raise exception 'Revisar rotina %',fn.proname; end if;
  execute patched;
 end loop;
end $$;

alter table public.visits alter column equipment_id drop not null;
create or replace function pcm_private.guard_simulation_visit() returns trigger
language plpgsql security definer set search_path='' as $$
declare test_equipment boolean;test_actor boolean;
begin
 if new.status<>'finalized' then return new;end if;
 if new.equipment_id is null then
  if not pcm_private.is_admin() or new.technician_id<>auth.uid() then raise exception 'Somente gestão';end if;
  select coalesce(auvo_id like 'PCM-TEST-%',false) into test_equipment from public.clients where id=new.client_id;
 else
  select coalesce(auvo_id like 'PCM-TEST-%',false) into test_equipment from public.equipment where id=new.equipment_id;
 end if;
 test_actor:=new.technician_id in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002');
 if test_equipment is distinct from test_actor then raise exception 'Confira se a conta e o cadastro são da mesma base.';end if;
 return new;
end $$;
insert into public.service_types(name,kind,active)
select 'Inspeção','other',true where not exists(select 1 from public.service_types where name='Inspeção');

create or replace function public.pcm_client_service(v uuid, customer uuid, service uuid, s timestamptz, f timestamptz, work text)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 if not pcm_private.is_admin() or not exists(select 1 from public.service_types where id=service and active and kind='other' and name not in ('Ascensão','Instalação','Desmontagem','Manutenção Preventiva avulsa'))
 or nullif(trim(work),'') is null then raise exception 'Confira acesso, serviço e descrição';end if;
 insert into public.visits(id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,description)
 values(v,customer,auth.uid(),service,'finalized',s,f,'unknown','unknown',trim(work));
 insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(auth.uid(),'visits',v,'insert',jsonb_build_object('client_id',customer,'service_type_id',service));
 return v;
end $$;

alter table public.plan_day_items add column if not exists appointment_time time,
 add column if not exists appointment_equipment uuid references public.equipment,
 add column if not exists appointment_client uuid references public.clients;
create or replace function public.pcm_appointment(d date,h time,customer uuid,eq uuid,tech uuid,obs text)
returns void language plpgsql security definer set search_path='' as $$
declare label text;
begin
 if not pcm_private.is_admin() or d is null or h is null or tech is null then raise exception 'Confira acesso, data, horário e técnico';end if;
 select concat_ws(' · ',to_char(h,'HH24:MI'),c.name,e.name,e.asset_code,nullif(trim(obs),'')) into label from public.equipment e join public.clients c on c.id=e.client_id where e.id=eq and e.active and c.id=customer;
 if label is null or length(label)>200 then raise exception 'Confira equipamento e cliente ou reduza a observação (200 caracteres no total)';end if;
 insert into public.plan_day_items(id,day,note,technician_id,updated_by,appointment_time,appointment_equipment,appointment_client)
 select 'e-'||floor(extract(epoch from clock_timestamp())*1000000)::bigint,d,label,tech,auth.uid(),h,eq,customer
 where exists(select 1 from public.profiles where id=tech and active and role='technician');
 if not found then raise exception 'Técnico indisponível';end if;
end $$;
revoke execute on function public.pcm_client_service,public.pcm_appointment from public,anon;
grant execute on function public.pcm_client_service,public.pcm_appointment to authenticated;
