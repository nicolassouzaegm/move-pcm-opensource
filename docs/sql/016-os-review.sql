begin;
create table if not exists public.visit_os_reviews(
 id uuid primary key default gen_random_uuid(),visit_id uuid not null references public.visits(id),review_no integer not null check(review_no>0),visit_revision integer not null,
 reviewed_by uuid not null references public.profiles(id),reviewed_at timestamptz not null default now(),data jsonb not null,
 unique(visit_id,review_no)
);
alter table public.visit_os_reviews enable row level security;
revoke all on public.visit_os_reviews from anon,authenticated;
grant select on public.visit_os_reviews to authenticated;
grant select,insert on public.visit_os_reviews to service_role;
create policy pcm_os_reviews_admin_read on public.visit_os_reviews for select to authenticated using ((select pcm_private.is_admin()));
create or replace function public.pcm_os_data(p_visit uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if not pcm_private.is_admin() then raise exception 'Emissão de OS restrita à gestão';end if;
 select jsonb_build_object('visit',to_jsonb(v),'client',jsonb_build_object('name',c.name,'auvo_id',c.auvo_id),'equipment',jsonb_build_object('name',e.name,'asset_code',e.asset_code,'category',t.name,'auvo_id',e.auvo_id),'technician',p.name,'service',s.name,
 'homologation',(v.technician_id in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002') or c.auvo_id like 'PCM-TEST-%' or e.auvo_id like 'PCM-TEST-%'),
 'plan',(select jsonb_build_object('title',pv.title,'version',pv.version,'source_reference',pv.source_reference) from public.maintenance_cycles mc join public.plan_versions pv on pv.id=mc.plan_version_id where mc.id=v.cycle_id),
 'items',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'code',i.code,'description',i.description,'criteria',i.acceptance_criteria,'competence',o.competence,'result',r.result,'reason',r.reason) order by i.sort_order,o.competence),'[]') from public.visit_item_results r join public.scheduled_occurrences o on o.id=r.occurrence_id join public.plan_items i on i.id=o.item_id where r.visit_id=v.id),
 'attachments',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'kind',a.kind,'path',a.storage_path,'mime',a.mime_type) order by a.created_at,a.id),'[]') from public.attachments a where a.visit_id=v.id),
 'pending_opened',(select coalesce(jsonb_agg(jsonb_build_object('description',x.description,'parts',x.parts_required)),'[]') from public.technical_pending x where x.origin_visit_id=v.id),
 'pending_resolved',(select coalesce(jsonb_agg(jsonb_build_object('description',x.description,'solution',x.resolution_description)),'[]') from public.technical_pending x where x.resolved_visit_id=v.id),
 'auvo_task_id',(select o.auvo_task_id from public.integration_outbox o where o.visit_id=v.id),
 'review',(select jsonb_build_object('id',r.id,'review_no',r.review_no,'visit_revision',r.visit_revision,'reviewed_at',r.reviewed_at,'reviewer',rp.name,'data',r.data) from public.visit_os_reviews r join public.profiles rp on rp.id=r.reviewed_by where r.visit_id=v.id order by r.review_no desc limit 1))
 into result from public.visits v join public.clients c on c.id=v.client_id join public.equipment e on e.id=v.equipment_id join public.equipment_types t on t.id=e.type_id join public.profiles p on p.id=v.technician_id join public.service_types s on s.id=v.service_type_id where v.id=p_visit and v.status='finalized';
 if result is null then raise exception 'Atendimento finalizado não localizado';end if;return result;
end $$;
revoke all on function public.pcm_os_data(uuid) from public,anon;
grant execute on function public.pcm_os_data(uuid) to authenticated;
create or replace function pcm_private.save_os_review(p_visit uuid,p_revision integer,p_review_no integer,p_data jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v public.visits%rowtype;n integer;clean jsonb;
begin
if not pcm_private.is_admin() then raise exception 'Emissão de OS restrita à gestão';end if;
select * into v from public.visits where id=p_visit and status='finalized' for update;
if not found or v.revision<>p_revision then raise exception 'Atendimento alterado; atualize antes de revisar';end if;
select coalesce(max(review_no),0) into n from public.visit_os_reviews where visit_id=p_visit;
if n<>p_review_no then raise exception 'Outra revisão foi gravada; atualize a OS';end if;
if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>24000 then raise exception 'Dados complementares inválidos';end if;
if coalesce(p_data->>'safety','') not in ('not_evaluated','safe','restricted','unsafe') then raise exception 'Conclusão de segurança inválida';end if;
if p_data->>'safety'<>'not_evaluated' and (coalesce(btrim(p_data->>'safety_notes'),'')='' or coalesce(btrim(p_data->>'evaluator'),'')='') then raise exception 'Informe o profissional responsável e o fundamento da avaliação';end if;
if p_data->>'safety'='unsafe' and v.final_state in ('running','running_pending') then raise exception 'Condição de segurança incompatível com equipamento registrado em operação; regularize o atendimento antes de emitir';end if;
if p_data->>'safety' in ('safe','restricted') and v.final_state='unknown' then raise exception 'Não há condição operacional registrada para fundamentar liberação';end if;
select jsonb_object_agg(k,coalesce(p_data->>k,'')) into clean from unnest(array['provider_cnpj','client_cnpj','location','serial','rt','crea','art','evaluator','safety','safety_notes','signer','signer_role','tests','restrictions']) k;
insert into public.visit_os_reviews(visit_id,review_no,visit_revision,reviewed_by,data) values(p_visit,n+1,p_revision,auth.uid(),clean);
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values,reason) values(auth.uid(),'visit_os_reviews',p_visit,'insert',jsonb_build_object('review_no',n+1,'visit_revision',p_revision),'Complementação documental da OS');
return n+1;
end $$;
revoke all on function pcm_private.save_os_review(uuid,integer,integer,jsonb) from public,anon;
grant execute on function pcm_private.save_os_review(uuid,integer,integer,jsonb) to authenticated;
create or replace function public.pcm_save_os_review(p_visit uuid,p_revision integer,p_review_no integer,p_data jsonb) returns integer language sql security invoker set search_path='' as $$select pcm_private.save_os_review(p_visit,p_revision,p_review_no,p_data)$$;
revoke all on function public.pcm_save_os_review(uuid,integer,integer,jsonb) from public,anon;
grant execute on function public.pcm_save_os_review(uuid,integer,integer,jsonb) to authenticated;
commit;
notify pgrst,'reload schema';