insert into public.service_types(name,kind,active) values('Ascensão','other',true) on conflict(name) do nothing;
create or replace function pcm_private.finish_other(v uuid,e uuid,s timestamptz,f timestamptz,st text,fault text,work text,notes text,used text,needed text,files jsonb,resolutions jsonb,expected_client uuid,service uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); eq public.equipment%rowtype; svc uuid; x record; sig text;
begin
if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if v is null or s is null or f is null or f<=s or f>now()+interval '5 minutes' or st is null or st not in ('running','running_pending','stopped') or coalesce(trim(work),'')='' or ((st<>'running' or coalesce(trim(needed),'')<>'') and coalesce(trim(notes),'')='') then raise exception 'Dados inválidos'; end if;
if jsonb_typeof(files) is distinct from 'array' or jsonb_typeof(resolutions) is distinct from 'array' then raise exception 'Anexos ou resoluções inválidos'; end if;
select * into eq from public.equipment where id=e and active for update;
if not found then raise exception 'Equipamento indisponível'; end if;
select id into svc from public.service_types where id=service and name in ('Execução de Serviços','Visita técnica','Manutenção Preventiva avulsa','Ascensão') and active;
if svc is null then raise exception 'Serviço indisponível'; end if;
if exists(select 1 from public.visits where id=v and technician_id=a and equipment_id=e and client_id=expected_client and service_type_id=svc and status='finalized') then return v; end if;
perform pcm_private.check_visit_context(v,e,expected_client);
if exists(select 1 from public.service_types where id=svc and name='Ascensão') and (eq.installation_status<>'installed' or not exists(select 1 from public.equipment_types where id=eq.type_id and mobile)) then raise exception 'Pendência: ascensão exige equipamento móvel instalado.';end if;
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

create or replace function pcm_private.visit_operational_effects() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.status<>'finalized' or new.final_state is null or new.final_state not in ('running','running_pending','stopped') then return new;end if;
if new.started_at is null or new.ended_at is null or new.ended_at<=new.started_at then raise exception 'Horários inválidos';end if;
perform 1 from public.equipment where id=new.equipment_id for update;
if exists(select 1 from public.visits v where v.equipment_id=new.equipment_id and v.id<>new.id and v.status='finalized' and v.ended_at>new.ended_at) then raise exception 'Atendimento anterior a outro já finalizado; requer revisão administrativa';end if;
if new.final_state='stopped' then
if not exists(select 1 from public.downtime_events where equipment_id=new.equipment_id and ended_at is null) then
insert into public.downtime_events(equipment_id,opening_visit_id,started_at) values(new.equipment_id,new.id,case when exists(select 1 from public.service_types s where s.id=new.service_type_id and (s.kind='preventive' or s.name in ('Manutenção Preventiva mensal','Manutenção Preventiva avulsa','Ascensão'))) then new.ended_at else new.started_at end);
end if;
else update public.downtime_events set ended_at=new.ended_at,closing_visit_id=new.id where equipment_id=new.equipment_id and ended_at is null;end if;
if new.final_state in ('running_pending','stopped') or coalesce(btrim(new.parts_required),'')<>'' then
if coalesce(btrim(new.pending_description),btrim(new.description),'')='' then raise exception 'Descreva a pendência técnica';end if;
insert into public.technical_pending(equipment_id,origin_visit_id,description,parts_required,safety_blocking,opened_at) values(new.equipment_id,new.id,coalesce(nullif(btrim(new.pending_description),''),new.description),new.parts_required,null,new.ended_at);
end if;return new;
end $$;
create table public.visit_book_records(visit_id uuid primary key references public.visits(id),signed boolean not null,recorded_at timestamptz not null default now(),resolved_at timestamptz,resolved_by uuid references public.profiles(id),resolution text,check(resolved_at is null or (not signed and resolved_by is not null and resolution is not null and length(btrim(resolution))>0)));
alter table public.visit_book_records enable row level security;
revoke all on public.visit_book_records from anon,authenticated;
grant select on public.visit_book_records to authenticated;
create policy book_admin_read on public.visit_book_records for select to authenticated using ((select pcm_private.is_admin()));
create index pcm_book_resolver_idx on public.visit_book_records(resolved_by);
create or replace function pcm_private.record_visit_book(p_visit uuid,p_signed boolean) returns void language plpgsql security definer set search_path='' as $$
begin
if p_signed is null or not exists(select 1 from public.visits v join public.profiles p on p.id=v.technician_id where v.id=p_visit and v.status='finalized' and v.technician_id=auth.uid() and p.active) then raise exception 'Confirmação do livro inválida';end if;
insert into public.visit_book_records(visit_id,signed) values(p_visit,p_signed) on conflict(visit_id) do nothing;
if not exists(select 1 from public.visit_book_records where visit_id=p_visit and signed=p_signed) then raise exception 'Confirmação do livro já registrada com outro valor';end if;
end $$;
revoke all on function pcm_private.record_visit_book(uuid,boolean) from public,anon;
grant execute on function pcm_private.record_visit_book(uuid,boolean) to authenticated;
create or replace function public.pcm_finish_documented(p_rpc text,p_args jsonb,p_book_signed boolean) returns uuid language plpgsql security invoker set search_path='' as $$
declare a jsonb:=p_args;v uuid;
begin
if p_book_signed is null then raise exception 'Confirme se assinou o livro físico';end if;
case p_rpc
when 'pcm_finish_corrective' then v:=public.pcm_finish_corrective((a->>'v')::uuid,(a->>'e')::uuid,(a->>'s')::timestamptz,(a->>'f')::timestamptz,a->>'st',a->>'fault',a->>'work',a->>'notes',a->>'used',a->>'needed',a->'files',a->'resolutions',(a->>'expected_client')::uuid);
when 'pcm_finish_other' then v:=public.pcm_finish_other((a->>'v')::uuid,(a->>'e')::uuid,(a->>'s')::timestamptz,(a->>'f')::timestamptz,a->>'st',a->>'fault',a->>'work',a->>'notes',a->>'used',a->>'needed',a->'files',a->'resolutions',(a->>'expected_client')::uuid,(a->>'service')::uuid);
when 'pcm_finish_installation' then v:=public.pcm_finish_installation((a->>'v')::uuid,(a->>'e')::uuid,(a->>'s')::timestamptz,(a->>'f')::timestamptz,a->>'operation',a->>'work',a->>'st',a->>'notes',(a->>'expected_client')::uuid);
when 'pcm_finish_signed' then v:=public.pcm_finish_signed((a->>'p_visit')::uuid,(a->>'p_equipment')::uuid,(a->>'p_start')::timestamptz,(a->>'p_end')::timestamptz,a->>'p_state',a->>'p_description',a->'p_answers',a->>'p_parts_used',a->>'p_parts_required',a->'p_resolutions',a->>'p_signature',(a->>'expected_client')::uuid,array(select jsonb_array_elements_text(a->'expected_occurrences')::uuid));
else raise exception 'Serviço inválido';
end case;
perform pcm_private.record_visit_book(v,p_book_signed);return v;
end $$;
revoke all on function public.pcm_finish_documented(text,jsonb,boolean) from public,anon;
grant execute on function public.pcm_finish_documented(text,jsonb,boolean) to authenticated;
create or replace function pcm_private.resolve_book(p_visit uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if coalesce(length(btrim(p_reason)),0) not between 1 and 2000 then raise exception 'Informe a evidência da regularização';end if;
update public.visit_book_records set resolved_at=now(),resolved_by=auth.uid(),resolution=btrim(p_reason) where visit_id=p_visit and not signed and resolved_at is null;
if not found then raise exception 'Pendência documental indisponível';end if;
insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values,reason) values(auth.uid(),'visit_book_records',p_visit,'update',jsonb_build_object('resolved',true),p_reason);
end $$;
revoke all on function pcm_private.resolve_book(uuid,text) from public,anon;
grant execute on function pcm_private.resolve_book(uuid,text) to authenticated;
create or replace function public.pcm_resolve_book(p_visit uuid,p_reason text) returns void language sql security invoker set search_path='' as $$select pcm_private.resolve_book(p_visit,p_reason)$$;
revoke all on function public.pcm_resolve_book(uuid,text) from public,anon;
grant execute on function public.pcm_resolve_book(uuid,text) to authenticated;
notify pgrst,'reload schema';