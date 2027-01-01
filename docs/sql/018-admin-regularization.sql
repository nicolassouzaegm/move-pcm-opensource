begin;
create table if not exists public.visit_amendments(
 id uuid primary key default gen_random_uuid(),visit_id uuid not null references public.visits(id),created_by uuid not null references public.profiles(id),created_at timestamptz not null default now(),reason text not null check(length(btrim(reason))>0),correction text not null check(length(btrim(correction))>0),visit_revision integer not null
);
alter table public.visit_amendments enable row level security;
revoke all on public.visit_amendments from anon,authenticated;
grant select on public.visit_amendments to authenticated;
create policy pcm_amendment_admin on public.visit_amendments for select to authenticated using ((select pcm_private.is_admin()));
create or replace function pcm_private.add_visit_amendment(p_visit uuid,p_reason text,p_correction text) returns uuid language plpgsql security definer set search_path='' as $$
declare v public.visits%rowtype; x uuid;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if coalesce(length(btrim(p_reason)),0) not between 1 and 2000 or coalesce(length(btrim(p_correction)),0) not between 1 and 10000 then raise exception 'Informe justificativa e correção documental';end if;
select * into v from public.visits where id=p_visit and status='finalized' for update;
if not found then raise exception 'Atendimento finalizado não localizado';end if;
insert into public.visit_amendments(visit_id,created_by,reason,correction,visit_revision) values(v.id,auth.uid(),btrim(p_reason),btrim(p_correction),v.revision) returning id into x;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values,reason) values(auth.uid(),'visit_amendments',x,'insert',jsonb_build_object('visit_id',v.id,'correction',p_correction),p_reason);
return x;
end $$;
revoke all on function pcm_private.add_visit_amendment(uuid,text,text) from public,anon;
grant execute on function pcm_private.add_visit_amendment(uuid,text,text) to authenticated;
create or replace function public.pcm_add_visit_amendment(p_visit uuid,p_reason text,p_correction text) returns uuid language sql security invoker set search_path='' as $$select pcm_private.add_visit_amendment(p_visit,p_reason,p_correction)$$;
revoke all on function public.pcm_add_visit_amendment(uuid,text,text) from public,anon;
grant execute on function public.pcm_add_visit_amendment(uuid,text,text) to authenticated;
create or replace function pcm_private.regularize_equipment(p_equipment uuid,p_expected_client uuid,p_client uuid,p_installation text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare e public.equipment%rowtype; after_row public.equipment%rowtype; mobile boolean; stamp timestamptz:=clock_timestamp();
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if coalesce(length(btrim(p_reason)),0) not between 1 and 2000 then raise exception 'Justificativa obrigatória';end if;
perform pg_advisory_xact_lock(90301);
perform pg_advisory_xact_lock(hashtextextended(p_equipment::text,0));
select * into e from public.equipment where id=p_equipment and active for update;
if not found or e.client_id is distinct from p_expected_client then raise exception 'Cadastro alterado ou indisponível. Atualize.';end if;
select t.mobile into mobile from public.equipment_types t where t.id=e.type_id;
if p_installation not in ('unknown','installed','dismantled') or p_installation is null then raise exception 'Situação de instalação inválida';end if;
if p_installation is distinct from e.installation_status and (e.installation_status<>'unknown' or exists(select 1 from public.visits where equipment_id=e.id and status='finalized') or exists(select 1 from public.maintenance_cycles where equipment_id=e.id)) then raise exception 'Regularização inicial somente sem histórico técnico ou ciclos. Use montagem/desmontagem para mudanças posteriores.';end if;
if p_installation='dismantled' and not mobile then raise exception 'Categoria não móvel';end if;
if p_client is distinct from e.client_id then
 if not mobile or p_installation<>'dismantled' or e.installation_status<>'dismantled' then raise exception 'Transferência somente de equipamento móvel já desmontado';end if;
 if exists(select 1 from public.contracts where equipment_id=e.id and active) or exists(select 1 from public.maintenance_cycles where equipment_id=e.id and ended_at is null) or exists(select 1 from public.downtime_events where equipment_id=e.id and ended_at is null) then raise exception 'Encerre contratos, ciclos e indisponibilidade antes da transferência';end if;
 if not exists(select 1 from public.clients where id=p_client and active) then raise exception 'Cliente indisponível';end if;
 update public.equipment_client_history set valid_until=stamp where equipment_id=e.id and valid_until is null;
 insert into public.equipment_client_history(equipment_id,client_id,valid_from) values(e.id,p_client,stamp);
end if;
update public.equipment set client_id=p_client,installation_status=p_installation where id=e.id returning * into after_row;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'equipment',e.id,'update',to_jsonb(e),to_jsonb(after_row),p_reason);
end $$;
revoke all on function pcm_private.regularize_equipment(uuid,uuid,uuid,text,text) from public,anon;
grant execute on function pcm_private.regularize_equipment(uuid,uuid,uuid,text,text) to authenticated;
create or replace function public.pcm_regularize_equipment(p_equipment uuid,p_expected_client uuid,p_client uuid,p_installation text,p_reason text) returns void language sql security invoker set search_path='' as $$select pcm_private.regularize_equipment(p_equipment,p_expected_client,p_client,p_installation,p_reason)$$;
revoke all on function public.pcm_regularize_equipment(uuid,uuid,uuid,text,text) from public,anon;
grant execute on function public.pcm_regularize_equipment(uuid,uuid,uuid,text,text) to authenticated;
insert into public.equipment_client_history(equipment_id,client_id,valid_from) select e.id,e.client_id,now() from public.equipment e where not exists(select 1 from public.equipment_client_history h where h.equipment_id=e.id and h.valid_until is null);
commit;
notify pgrst,'reload schema';