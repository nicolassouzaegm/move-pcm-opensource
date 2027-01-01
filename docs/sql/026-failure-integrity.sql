create table public.failure_classifications(
 visit_id uuid primary key references public.visits(id),
 original_subsystem text not null check(original_subsystem in ('Elétrico','Mecânico','Estrutural','Operação','Segurança','Outros','Não identificado')),
 original_component text not null check(length(btrim(original_component)) between 1 and 120),
 subsystem text not null check(subsystem in ('Elétrico','Mecânico','Estrutural','Operação','Segurança','Outros','Não identificado')),
 component text not null check(length(btrim(component)) between 1 and 120),
 recorded_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid references public.profiles(id), review_reason text
);
alter table public.failure_classifications enable row level security;
revoke all on public.failure_classifications from public,anon,authenticated;
grant select on public.failure_classifications to authenticated;
create policy failure_admin_read on public.failure_classifications for select to authenticated using ((select pcm_private.is_admin()));
create index failure_reviewed_by_idx on public.failure_classifications(reviewed_by);
create or replace function pcm_private.record_failure_classification(p_visit uuid,p_data jsonb) returns void language plpgsql security definer set search_path='' as $$
declare sub text:=p_data->>'subsystem'; comp text:=upper(btrim(p_data->>'component'));
begin
if not exists(select 1 from public.visits v join public.service_types s on s.id=v.service_type_id join public.profiles p on p.id=v.technician_id where v.id=p_visit and v.status='finalized' and v.technician_id=auth.uid() and p.active and s.name='Manutenção Corretiva') then raise exception 'Classificação inválida';end if;
if sub is null or sub not in ('Elétrico','Mecânico','Estrutural','Operação','Segurança','Outros','Não identificado') or coalesce(length(comp),0) not between 1 and 120 then raise exception 'Informe subsistema e componente, ou Não identificado';end if;
insert into public.failure_classifications(visit_id,original_subsystem,original_component,subsystem,component) values(p_visit,sub,comp,sub,comp) on conflict(visit_id) do nothing;
if not exists(select 1 from public.failure_classifications where visit_id=p_visit and original_subsystem=sub and original_component=comp) then raise exception 'Classificação divergente no reenvio';end if;
end $$;
revoke all on function pcm_private.record_failure_classification(uuid,jsonb) from public,anon;
grant execute on function pcm_private.record_failure_classification(uuid,jsonb) to authenticated;
create or replace function pcm_private.review_failure(p_visit uuid,p_subsystem text,p_component text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare oldrow jsonb; comp text:=upper(btrim(p_component));
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if p_subsystem is null or p_subsystem not in ('Elétrico','Mecânico','Estrutural','Operação','Segurança','Outros','Não identificado') or coalesce(length(comp),0) not between 1 and 120 or coalesce(length(btrim(p_reason)),0) not between 1 and 2000 then raise exception 'Informe classificação e justificativa';end if;
select to_jsonb(f) into oldrow from public.failure_classifications f where visit_id=p_visit for update;
if not found then raise exception 'Classificação técnica não registrada';end if;
update public.failure_classifications set subsystem=p_subsystem,component=comp,reviewed_at=now(),reviewed_by=auth.uid(),review_reason=btrim(p_reason) where visit_id=p_visit;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'failure_classifications',p_visit,'update',oldrow,(select to_jsonb(f) from public.failure_classifications f where visit_id=p_visit),p_reason);
end $$;
revoke all on function pcm_private.review_failure(uuid,text,text,text) from public,anon;
grant execute on function pcm_private.review_failure(uuid,text,text,text) to authenticated;
create or replace function public.pcm_review_failure(p_visit uuid,p_subsystem text,p_component text,p_reason text) returns void language sql security invoker set search_path='' as $$select pcm_private.review_failure(p_visit,p_subsystem,p_component,p_reason)$$;
revoke all on function public.pcm_review_failure(uuid,text,text,text) from public,anon;
grant execute on function public.pcm_review_failure(uuid,text,text,text) to authenticated;
create or replace function public.pcm_finish_documented(p_rpc text,p_args jsonb,p_book_signed boolean) returns uuid language plpgsql security invoker set search_path='' as $$
declare a jsonb:=p_args;v uuid;
begin
if p_book_signed is null then raise exception 'Confirme se assinou o livro físico';end if;
case p_rpc
when 'pcm_finish_corrective' then v:=public.pcm_finish_corrective((a->>'v')::uuid,(a->>'e')::uuid,(a->>'s')::timestamptz,(a->>'f')::timestamptz,a->>'st',a->>'fault',a->>'work',a->>'notes',a->>'used',a->>'needed',a->'files',a->'resolutions',(a->>'expected_client')::uuid);
when 'pcm_finish_other' then v:=public.pcm_finish_other((a->>'v')::uuid,(a->>'e')::uuid,(a->>'s')::timestamptz,(a->>'f')::timestamptz,a->>'st',a->>'fault',a->>'work',a->>'notes',a->>'used',a->>'needed',a->'files',a->'resolutions',(a->>'expected_client')::uuid,(a->>'service')::uuid);
when 'pcm_finish_installation' then v:=pcm_private.finish_installation_signed((a->>'v')::uuid,(a->>'e')::uuid,(a->>'s')::timestamptz,(a->>'f')::timestamptz,a->>'operation',a->>'work',a->>'st',a->>'notes',(a->>'expected_client')::uuid,a->>'signature');
when 'pcm_finish_signed' then v:=public.pcm_finish_signed((a->>'p_visit')::uuid,(a->>'p_equipment')::uuid,(a->>'p_start')::timestamptz,(a->>'p_end')::timestamptz,a->>'p_state',a->>'p_description',a->'p_answers',a->>'p_parts_used',a->>'p_parts_required',a->'p_resolutions',a->>'p_signature',(a->>'expected_client')::uuid,array(select jsonb_array_elements_text(a->'expected_occurrences')::uuid));
else raise exception 'Serviço inválido';
end case;
perform pcm_private.record_visit_book(v,p_book_signed);
if p_rpc='pcm_finish_corrective' and a ? 'classification' then perform pcm_private.record_failure_classification(v,a->'classification');end if;
return v;
end $$;
revoke all on function public.pcm_finish_documented(text,jsonb,boolean) from public,anon;
grant execute on function public.pcm_finish_documented(text,jsonb,boolean) to authenticated;


create or replace function pcm_private.integrity_report() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
return jsonb_build_object('checked_at',now(),'visits',(select count(*) from public.visits where status='finalized'),'attachments',(select count(*) from public.attachments),'missing_objects',(select count(*) from public.attachments a where not exists(select 1 from storage.objects o where o.bucket_id='pcm-attachments' and o.name=a.storage_path)),'missing_signature_links',(select count(*) from public.visits v where v.signature_path is not null and not exists(select 1 from public.attachments a where a.visit_id=v.id and a.kind='signature' and a.storage_path=v.signature_path)),'public_bucket',(select public from storage.buckets where id='pcm-attachments'),'rls_disabled',(select coalesce(jsonb_agg(c.relname),'[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity),'mismatched_open_cycles',(select count(*) from public.maintenance_cycles c join public.equipment e on e.id=c.equipment_id where c.ended_at is null and e.installation_status='dismantled'),'auvo_enabled',(select enabled from public.auvo_delivery_settings where singleton));
end $$;
revoke all on function pcm_private.integrity_report() from public,anon;
grant execute on function pcm_private.integrity_report() to authenticated;
create or replace function public.pcm_integrity_report() returns jsonb language sql stable security invoker set search_path='' as $$select pcm_private.integrity_report()$$;
revoke all on function public.pcm_integrity_report() from public,anon;
grant execute on function public.pcm_integrity_report() to authenticated;
notify pgrst,'reload schema';