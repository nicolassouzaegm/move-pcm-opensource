begin;

create or replace function public.pcm_finish_preventive(p_visit uuid,p_equipment uuid,p_start timestamptz,p_end timestamptz,p_state text,p_description text,p_answers jsonb,p_parts_used text,p_parts_required text) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); eq public.equipment%rowtype; cy public.maintenance_cycles%rowtype; svc uuid; month date; n int; 
begin
if actor is null or not exists(select 1 from public.profiles where id=actor and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if p_visit is null or p_start is null or p_end is null or p_end<=p_start or p_end>now()+interval '5 minutes' or p_state is null or p_state not in ('running','running_pending','stopped') then raise exception 'Horários ou condição inválidos'; end if;
if (p_state<>'running' or coalesce(btrim(p_parts_required),'')<>'') and coalesce(btrim(p_description),'')='' then raise exception 'Descreva a condição do equipamento'; end if;
select * into eq from public.equipment where id=p_equipment and active for update;
if not found then raise exception 'Equipamento indisponível'; end if;
if exists(select 1 from public.visits where id=p_visit and technician_id=actor and equipment_id=p_equipment and status='finalized') then return p_visit; end if;
select * into cy from public.maintenance_cycles where equipment_id=eq.id and ended_at is null for update;
if not found then raise exception 'Ciclo indisponível'; end if;
if not exists(select 1 from public.contracts where id=cy.contract_id and active and starts_on<= (p_end at time zone 'America/Sao_Paulo')::date and (ends_on is null or ends_on >= (p_end at time zone 'America/Sao_Paulo')::date)) then raise exception 'Contrato indisponível'; end if;
month:=date_trunc('month',p_end at time zone 'America/Sao_Paulo')::date;
select id into svc from public.service_types where name='Manutenção Preventiva mensal' and active;
if svc is null then raise exception 'Tipo de serviço indisponível'; end if;
if jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'Checklist inválido'; end if;
select count(distinct item_id) into n from public.scheduled_occurrences where cycle_id=cy.id and status='open' and competence<=month;
if n=0 or jsonb_array_length(p_answers)<>n then raise exception 'Checklist alterado. Atualize antes de finalizar'; end if;
if exists(select 1 from jsonb_to_recordset(p_answers) a(item_id uuid,done boolean,reason text) where a.done is null or (not a.done and coalesce(btrim(a.reason),'')='') or not exists(select 1 from public.scheduled_occurrences o where o.item_id=a.item_id and o.cycle_id=cy.id and o.status='open' and o.competence<=month)) or (select count(distinct item_id) from jsonb_to_recordset(p_answers) a(item_id uuid))<>n then raise exception 'Respostas inválidas'; end if;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,cycle_id,competence,status,started_at,ended_at,initial_state,final_state,description,pending_description,parts_used,parts_required) values(p_visit,eq.id,eq.client_id,actor,svc,cy.id,month,'finalized',p_start,p_end,eq.operational_status,p_state,p_description,case when p_state<>'running' or coalesce(btrim(p_parts_required),'')<>'' then p_description end,nullif(btrim(p_parts_used),''),nullif(btrim(p_parts_required),''));
insert into public.visit_item_results(visit_id,occurrence_id,cycle_id,result,reason) select p_visit,o.id,cy.id,case when a.done then 'done' else 'not_done' end,case when not a.done then a.reason end from public.scheduled_occurrences o join jsonb_to_recordset(p_answers) a(item_id uuid,done boolean,reason text) on a.item_id=o.item_id where o.cycle_id=cy.id and o.status='open' and o.competence<=month;
update public.scheduled_occurrences o set status='completed',completed_at=p_end,completed_visit_id=p_visit from jsonb_to_recordset(p_answers) a(item_id uuid,done boolean) where o.cycle_id=cy.id and o.item_id=a.item_id and a.done and o.status='open' and o.competence<=month;
update public.equipment set operational_status=p_state where id=eq.id;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(actor,'visits',p_visit,'insert',jsonb_build_object('equipment_id',eq.id,'final_state',p_state));
return p_visit;
end $$;
revoke all on function public.pcm_finish_preventive(uuid,uuid,timestamptz,timestamptz,text,text,jsonb,text,text) from public,anon,authenticated;
commit;