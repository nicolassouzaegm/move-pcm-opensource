create or replace function pcm_private.finish_installation_signed(v uuid,e uuid,s timestamptz,f timestamptz,operation text,work text,st text,notes text, expected_client uuid, sig text) returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); eq public.equipment%rowtype; svc uuid; d date; k uuid; pl uuid; cy uuid;
begin
if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' or operation is null or operation not in ('installation','dismantling') or coalesce(trim(work),'')='' then raise exception 'Dados inválidos'; end if;
if operation='installation' and (st is null or st not in ('running','running_pending','stopped') or (st<>'running' and coalesce(trim(notes),'')='')) then raise exception 'Condição inválida'; end if;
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
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,description,pending_description,signature_path) values(v,e,eq.client_id,a,svc,'finalized',s,f,eq.operational_status,case when operation='dismantling' then 'unknown' else st end,work,notes,sig);
if sig is not null then insert into public.attachments(visit_id,kind,storage_path,mime_type) values(v,'signature',sig,'image/png');end if;
if operation='dismantling' then update public.downtime_events set ended_at=f,closing_visit_id=v where equipment_id=e and ended_at is null; end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'visits',v,'insert',jsonb_build_object('operation',operation,'equipment_id',e,'cycle_id',cy));
return v;
end $$;

revoke all on function pcm_private.finish_installation_signed(uuid,uuid,timestamptz,timestamptz,text,text,text,text,uuid,text) from public,anon;
grant execute on function pcm_private.finish_installation_signed(uuid,uuid,timestamptz,timestamptz,text,text,text,text,uuid,text) to authenticated;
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
perform pcm_private.record_visit_book(v,p_book_signed);return v;
end $$;
revoke all on function public.pcm_finish_documented(text,jsonb,boolean) from public,anon;
grant execute on function public.pcm_finish_documented(text,jsonb,boolean) to authenticated;

notify pgrst,'reload schema';