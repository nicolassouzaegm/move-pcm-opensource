begin;
create function pcm_private.finish_other(v uuid,e uuid,s timestamptz,f timestamptz,st text,fault text,work text,notes text,used text,needed text,files jsonb,resolutions jsonb,expected_client uuid,service uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); eq public.equipment%rowtype; svc uuid; x record; sig text;
begin
if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' or st is null or st not in ('running','running_pending','stopped') or coalesce(trim(work),'')='' or ((st<>'running' or coalesce(trim(needed),'')<>'') and coalesce(trim(notes),'')='') then raise exception 'Dados inválidos'; end if;
if jsonb_typeof(files) is distinct from 'array' or jsonb_typeof(resolutions) is distinct from 'array' then raise exception 'Anexos ou resoluções inválidos'; end if;
select * into eq from public.equipment where id=e and active for update;
if not found then raise exception 'Equipamento indisponível'; end if;
select id into svc from public.service_types where id=service and name in ('Execução de Serviços','Visita técnica','Manutenção Preventiva avulsa') and active;
if svc is null then raise exception 'Serviço indisponível'; end if;
if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and client_id=expected_client and service_type_id=svc and status='finalized') then return v; end if;
perform pcm_private.check_visit_context(v,e,expected_client);
for x in select * from jsonb_to_recordset(files) as z(path text,kind text,mime text) loop
if x.path is null or x.kind is null or x.mime is null or x.kind not in ('photo','signature') or x.mime not in ('image/png','image/jpeg','image/webp') or x.path not like a::text||'/'||v::text||'/%' or not exists(select 1 from storage.objects where bucket_id='pcm-attachments' and name=x.path and metadata->>'mimetype'=x.mime) then raise exception 'Anexo inválido'; end if;
if x.kind='signature' then if sig is not null or x.mime<>'image/png' then raise exception 'Assinatura inválida'; end if; sig:=x.path; end if;
end loop;
insert into public.visits(id,equipment_id,client_id,technician_id,service_type_id,status,started_at,ended_at,initial_state,final_state,fault_description,description,pending_description,parts_used,parts_required,signature_path) values(v,e,eq.client_id,a,svc,'finalized',s,f,eq.operational_status,st,fault,work,notes,used,needed,sig);
update public.equipment set operational_status=st where id=e;
insert into public.attachments(visit_id,kind,storage_path,mime_type) select v,z.kind,z.path,z.mime from jsonb_to_recordset(files) z(path text,kind text,mime text);
for x in select * from jsonb_to_recordset(resolutions) z(pending_id uuid,solution text) loop perform pcm_private.resolve_pending(x.pending_id,v,x.solution); end loop;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'visits',v,'insert',jsonb_build_object('equipment_id',e,'final_state',st,'kind','other','service_type_id',svc));
return v;
end $$;
revoke all on function pcm_private.finish_other(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,jsonb,jsonb,uuid,uuid) from public,anon,authenticated;
grant execute on function pcm_private.finish_other(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,jsonb,jsonb,uuid,uuid) to authenticated;
create function public.pcm_finish_other(v uuid,e uuid,s timestamptz,f timestamptz,st text,fault text,work text,notes text,used text,needed text,files jsonb,resolutions jsonb,expected_client uuid,service uuid) returns uuid language sql security invoker set search_path='' as $$ select pcm_private.finish_other(v,e,s,f,st,fault,work,notes,used,needed,files,resolutions,expected_client,service) $$;
revoke all on function public.pcm_finish_other(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,jsonb,jsonb,uuid,uuid) from public,anon,authenticated;
grant execute on function public.pcm_finish_other(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,jsonb,jsonb,uuid,uuid) to authenticated;
commit;