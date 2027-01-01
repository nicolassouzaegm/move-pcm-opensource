begin;
alter table public.technical_pending add column if not exists resolution_description text;
create function pcm_private.resolve_pending(p_pending uuid,p_visit uuid,p_solution text) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); v public.visits%rowtype; q public.technical_pending%rowtype;
begin
if actor is null or not exists(select 1 from public.profiles where id=actor and active and role in ('admin','technician')) then raise exception 'Acesso restrito'; end if;
if coalesce(btrim(p_solution),'')='' then raise exception 'Descreva a solução'; end if;
select * into v from public.visits where id=p_visit and status='finalized' and technician_id=actor;
if not found then raise exception 'Atendimento próprio finalizado obrigatório'; end if;
select * into q from public.technical_pending where id=p_pending for update;
if not found or q.equipment_id<>v.equipment_id or q.origin_visit_id=v.id or q.opened_at>v.ended_at then raise exception 'Pendência incompatível'; end if;
if q.status='resolved' then if q.resolved_visit_id=v.id and q.resolution_description=btrim(p_solution) then return; end if; raise exception 'Pendência já resolvida'; end if;
update public.technical_pending set status='resolved',resolved_visit_id=v.id,resolved_at=v.ended_at,resolution_description=btrim(p_solution) where id=q.id;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values) values(actor,'technical_pending',q.id,'update',to_jsonb(q),jsonb_build_object('status','resolved','resolved_visit_id',v.id,'resolution_description',btrim(p_solution)));
end $$;
revoke all on function pcm_private.resolve_pending(uuid,uuid,text) from public,anon,authenticated;
commit;