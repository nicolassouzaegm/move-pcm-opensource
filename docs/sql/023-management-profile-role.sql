CREATE OR REPLACE FUNCTION public.pcm_management_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
 'profiles',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'active',active,'role',role)),'[]') from public.profiles),
 'outbox',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'visit_id',visit_id,'status',status,'attempts',attempts,'last_error',last_error)),'[]') from public.integration_outbox where status in ('failed','pending','processing'))
);
end $function$
;
notify pgrst,'reload schema';