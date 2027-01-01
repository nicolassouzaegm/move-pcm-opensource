begin;
alter table public.integration_outbox add column if not exists phase text not null default 'queued';
alter table public.integration_outbox add column if not exists claimed_at timestamptz;
alter table public.integration_outbox add column if not exists claim_token uuid;
create table if not exists public.auvo_delivery_settings(singleton boolean primary key default true check(singleton),enabled boolean not null default false,creator_auvo_id text references public.auvo_technicians(auvo_id),changed_at timestamptz not null default now());
alter table public.auvo_delivery_settings enable row level security;
revoke all on public.auvo_delivery_settings from anon,authenticated;
grant select on public.auvo_delivery_settings to authenticated;
grant select,insert,update on public.auvo_delivery_settings to service_role;
create policy auvo_delivery_admin_read on public.auvo_delivery_settings for select to authenticated using ((select pcm_private.is_admin()));
insert into public.auvo_delivery_settings(singleton) values(true) on conflict do nothing;
create or replace function pcm_private.queue_auvo_visit() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.status<>'finalized' or new.technician_id in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002') or exists(select 1 from public.equipment where id=new.equipment_id and auvo_id like 'PCM-TEST-%') or exists(select 1 from public.clients where id=new.client_id and auvo_id like 'PCM-TEST-%') then return new;end if;
insert into public.integration_outbox(visit_id,external_id,desired_revision) values(new.id,'MOVE-PCM-'||new.id::text,new.revision) on conflict(visit_id) do nothing;
return new;end $$;
revoke all on function pcm_private.queue_auvo_visit() from public,anon,authenticated;
drop trigger if exists pcm_queue_auvo_visit on public.visits;
create trigger pcm_queue_auvo_visit after insert on public.visits for each row execute function pcm_private.queue_auvo_visit();
create or replace function public.pcm_auvo_claim(p_id uuid default null) returns setof public.integration_outbox language plpgsql security invoker set search_path='' as $$
begin
if current_user<>'service_role' then raise exception 'Acesso restrito';end if;
if not exists(select 1 from public.auvo_delivery_settings where singleton and enabled and creator_auvo_id is not null) then return;end if;
return query with candidate as(
 select o.id from public.integration_outbox o join public.visits v on v.id=o.visit_id join public.equipment e on e.id=v.equipment_id join public.clients c on c.id=v.client_id
 where v.status='finalized' and v.technician_id not in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002') and e.auvo_id not like 'PCM-TEST-%' and c.auvo_id not like 'PCM-TEST-%'
 and (p_id is null or o.id=p_id) and ((o.status in ('pending','failed') and (o.next_attempt_at<=now() or p_id is not null)) or (o.status='processing' and o.claimed_at<now()-interval '10 minutes'))
 and o.phase in ('queued','creating','created','retryable')
 order by o.created_at for update of o skip locked limit 1
 ) update public.integration_outbox o set status='processing',attempts=o.attempts+1,claimed_at=now(),claim_token=gen_random_uuid(),last_error=null from candidate where o.id=candidate.id returning o.*;
end $$;
revoke all on function public.pcm_auvo_claim(uuid) from public,anon,authenticated;
grant execute on function public.pcm_auvo_claim(uuid) to service_role;
create or replace function pcm_private.set_auvo_mapping(p_profile uuid,p_auvo text) returns void language plpgsql security definer set search_path='' as $$
declare before_row public.profiles%rowtype;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito';end if;
if p_profile in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002') then raise exception 'Conta de homologação não pode ser vinculada';end if;
if p_auvo is not null and not exists(select 1 from public.auvo_technicians where auvo_id=p_auvo and active is distinct from false) then raise exception 'Usuário Auvo indisponível';end if;
perform pg_advisory_xact_lock(91601);
select * into before_row from public.profiles where id=p_profile and active for update;
if not found then raise exception 'Conta PCM indisponível';end if;
if p_auvo is not null and exists(select 1 from public.profiles where auvo_id=p_auvo and id<>p_profile) then raise exception 'Usuário Auvo já vinculado';end if;
update public.profiles set auvo_id=p_auvo where id=p_profile;
insert into public.audit_events(actor_id,entity_type,entity_id,action,old_values,new_values,reason) values(auth.uid(),'profiles',p_profile,'update',jsonb_build_object('auvo_id',before_row.auvo_id),jsonb_build_object('auvo_id',p_auvo),'Vínculo de usuário Auvo');
end $$;
revoke all on function pcm_private.set_auvo_mapping(uuid,text) from public,anon;
grant execute on function pcm_private.set_auvo_mapping(uuid,text) to authenticated;
create or replace function public.pcm_set_auvo_mapping(p_profile uuid,p_auvo text) returns void language sql security invoker set search_path='' as $$select pcm_private.set_auvo_mapping(p_profile,p_auvo)$$;
revoke all on function public.pcm_set_auvo_mapping(uuid,text) from public,anon;
grant execute on function public.pcm_set_auvo_mapping(uuid,text) to authenticated;
commit;
notify pgrst,'reload schema';