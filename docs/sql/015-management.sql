begin;
create or replace function public.pcm_management_snapshot() returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito ao administrador';end if;
return jsonb_build_object(
 'as_of',now(),
 'clients',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'active',active,'auvo_id',auvo_id) order by name),'[]') from public.clients),
 'equipment',(select coalesce(jsonb_agg(to_jsonb(q) order by q.name),'[]') from (select e.id,e.name,e.asset_code,e.auvo_id,e.client_id,e.type_id,e.active,e.installation_status,e.operational_status,t.name category from public.equipment e join public.equipment_types t on t.id=e.type_id) q),
 'contracts',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.contracts c),
 'cycles',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.maintenance_cycles c),
 'plan_items',(select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (select id,plan_version_id,code,description,interval_months from public.plan_items) q),
 'occurrences',(select coalesce(jsonb_agg(to_jsonb(o)),'[]') from public.scheduled_occurrences o),
 'visits',(select coalesce(jsonb_agg(to_jsonb(q) order by q.ended_at),'[]') from (select v.id,v.equipment_id,v.client_id,v.technician_id,v.cycle_id,v.service_type_id,v.status,v.started_at,v.ended_at,v.initial_state,v.final_state,s.name service_name from public.visits v join public.service_types s on s.id=v.service_type_id where v.status='finalized') q),
 'pending',(select coalesce(jsonb_agg(to_jsonb(t) order by t.opened_at desc),'[]') from public.technical_pending t),
 'downtime',(select coalesce(jsonb_agg(to_jsonb(d) order by d.started_at desc),'[]') from public.downtime_events d),
 'profiles',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'active',active)),'[]') from public.profiles),
 'outbox',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'visit_id',visit_id,'status',status,'attempts',attempts,'last_error',last_error)),'[]') from public.integration_outbox where status in ('failed','pending','processing'))
);
end $$;
revoke all on function public.pcm_management_snapshot() from public,anon;
grant execute on function public.pcm_management_snapshot() to authenticated;
create or replace function pcm_private.set_pending_followup(p_id uuid,p_status text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare oldrow public.technical_pending%rowtype;newrow public.technical_pending%rowtype;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito ao administrador';end if;
if p_status is null or p_status not in ('open','in_progress') or coalesce(btrim(p_reason),'')='' then raise exception 'Informe situação e justificativa';end if;
select * into oldrow from public.technical_pending where id=p_id for update;
if not found or oldrow.status='resolved' then raise exception 'Pendência inexistente ou já resolvida';end if;
if oldrow.status=p_status then return;end if;
update public.technical_pending set status=p_status where id=p_id returning * into newrow;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'technical_pending',p_id,'update',to_jsonb(oldrow),to_jsonb(newrow),btrim(p_reason));
end $$;
revoke all on function pcm_private.set_pending_followup(uuid,text,text) from public,anon;
grant execute on function pcm_private.set_pending_followup(uuid,text,text) to authenticated;
create or replace function public.pcm_set_pending_followup(p_id uuid,p_status text,p_reason text) returns void language sql security invoker set search_path='' as $$select pcm_private.set_pending_followup(p_id,p_status,p_reason)$$;
revoke all on function public.pcm_set_pending_followup(uuid,text,text) from public,anon;
grant execute on function public.pcm_set_pending_followup(uuid,text,text) to authenticated;
commit;
notify pgrst,'reload schema';