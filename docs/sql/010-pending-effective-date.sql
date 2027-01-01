begin;
create or replace function pcm_private.visit_operational_effects() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.status<>'finalized' then return new; end if;
if new.final_state is null or new.final_state not in ('running','running_pending','stopped') then return new; end if;
if new.started_at is null or new.ended_at is null or new.ended_at<=new.started_at then raise exception 'Horários inválidos'; end if;
perform 1 from public.equipment where id=new.equipment_id for update;
if exists(select 1 from public.visits v where v.equipment_id=new.equipment_id and v.id<>new.id and v.status='finalized' and v.ended_at>new.ended_at) then raise exception 'Atendimento anterior a outro já finalizado; requer revisão administrativa'; end if;
if new.final_state='stopped' then
if not exists(select 1 from public.downtime_events where equipment_id=new.equipment_id and ended_at is null) then
insert into public.downtime_events(equipment_id,opening_visit_id,started_at) values(new.equipment_id,new.id,case when exists(select 1 from public.service_types s where s.id=new.service_type_id and (s.kind='preventive' or s.name in ('Manutenção Preventiva mensal','Manutenção Preventiva avulsa'))) then new.ended_at else new.started_at end);
end if;
else
update public.downtime_events set ended_at=new.ended_at,closing_visit_id=new.id where equipment_id=new.equipment_id and ended_at is null;
end if;
if new.final_state in ('running_pending','stopped') or coalesce(btrim(new.parts_required),'')<>'' then
if coalesce(btrim(new.pending_description),btrim(new.description),'')='' then raise exception 'Descreva a pendência técnica'; end if;
insert into public.technical_pending(equipment_id,origin_visit_id,description,parts_required,safety_blocking,opened_at) values(new.equipment_id,new.id,coalesce(nullif(btrim(new.pending_description),''),new.description),new.parts_required,null,new.ended_at);
end if;
return new;
end $$;
revoke all on function pcm_private.visit_operational_effects() from public,anon,authenticated;

commit;