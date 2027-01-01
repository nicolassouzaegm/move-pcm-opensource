create or replace function public.pcm_manage_equipment_link(p_equipment uuid,p_client uuid,p_status text) returns void language plpgsql security invoker set search_path='' as $$ declare e public.equipment%rowtype; begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito'; end if;
select * into e from public.equipment where id=p_equipment for update;
if not found then raise exception 'Equipamento não encontrado'; end if;
if p_status not in ('unknown','installed','dismantled','inactive') or (p_status='installed' and p_client is null) then raise exception 'Situação inválida'; end if;
if p_client is not null and not exists(select 1 from public.clients where id=p_client and active) then raise exception 'Cliente inválido'; end if;
if e.client_id is distinct from p_client or e.installation_status is distinct from p_status then
if exists(select 1 from public.contracts where equipment_id=e.id and active and (ends_on is null or ends_on>=current_date)) or exists(select 1 from public.maintenance_cycles where equipment_id=e.id and ended_at is null) or exists(select 1 from public.downtime_events where equipment_id=e.id and ended_at is null) or exists(select 1 from public.technical_pending where equipment_id=e.id and resolved_at is null) then raise exception 'Regularize contratos, ciclos, indisponibilidades e pendências em aberto antes de alterar o vínculo ou situação'; end if;
end if;
if e.client_id is distinct from p_client then update public.equipment_client_history set valid_until=now() where equipment_id=e.id and valid_until is null; if p_client is not null then insert into public.equipment_client_history(equipment_id,client_id,valid_from) values(e.id,p_client,now()); end if; end if;
update public.equipment set client_id=p_client,installation_status=p_status,active=(p_status<>'inactive'),registry_reviewed_at=now() where id=e.id;
end $$; revoke all on function public.pcm_manage_equipment_link(uuid,uuid,text) from public,anon; grant execute on function public.pcm_manage_equipment_link(uuid,uuid,text) to authenticated;