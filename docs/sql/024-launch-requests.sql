create table public.launch_requests(
 id uuid primary key default gen_random_uuid(),
 technician_id uuid not null references public.profiles(id),
 client_id uuid not null references public.clients(id),
 client_name text not null,
 service_date date not null,
 message text not null check(length(btrim(message)) between 1 and 2000),
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','completed','cancelled')),
 visit_id uuid unique references public.visits(id),
 completed_at timestamptz,
 cancelled_at timestamptz,
 cancellation_reason text,
 check((status='pending' and visit_id is null and completed_at is null and cancelled_at is null) or (status='completed' and visit_id is not null and completed_at is not null and cancelled_at is null) or (status='cancelled' and visit_id is null and completed_at is null and cancelled_at is not null and cancellation_reason is not null))
);
alter table public.launch_requests enable row level security;
revoke all on public.launch_requests from public,anon,authenticated;
grant select on public.launch_requests to authenticated;
create policy launch_requests_read on public.launch_requests for select to authenticated using ((select pcm_private.is_admin()) or (technician_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='technician')));
create index launch_requests_tech_status_idx on public.launch_requests(technician_id,status,created_at desc);
create index launch_requests_client_idx on public.launch_requests(client_id);
create index launch_requests_creator_idx on public.launch_requests(created_by);
create or replace function pcm_private.create_launch_request(p_technician uuid,p_client uuid,p_date date,p_message text) returns uuid language plpgsql security definer set search_path='' as $$
declare c public.clients%rowtype; rid uuid;
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão'; end if;
 if p_date is null or p_date>(now() at time zone 'America/Sao_Paulo')::date or coalesce(length(btrim(p_message)),0) not between 1 and 2000 then raise exception 'Informe uma data de serviço já realizado e a mensagem';end if;
 if not exists(select 1 from public.profiles where id=p_technician and active and role='technician') then raise exception 'Técnico indisponível';end if;
 select * into c from public.clients where id=p_client and active;
 if not found then raise exception 'Cliente indisponível';end if;
 if coalesce(c.auvo_id like 'PCM-TEST-%',false) is distinct from (p_technician in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002')) then raise exception 'Não misture operação real e homologação';end if;
 insert into public.launch_requests(technician_id,client_id,client_name,service_date,message,created_by) values(p_technician,p_client,c.name,p_date,btrim(p_message),auth.uid()) returning id into rid;
 insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(auth.uid(),'launch_requests',rid,'insert',jsonb_build_object('technician_id',p_technician,'client_id',p_client,'service_date',p_date));
 return rid;
end $$;
revoke all on function pcm_private.create_launch_request(uuid,uuid,date,text) from public,anon;
grant execute on function pcm_private.create_launch_request(uuid,uuid,date,text) to authenticated;
create or replace function public.pcm_create_launch_request(p_technician uuid,p_client uuid,p_date date,p_message text) returns uuid language sql security invoker set search_path='' as $$select pcm_private.create_launch_request(p_technician,p_client,p_date,p_message)$$;
revoke all on function public.pcm_create_launch_request(uuid,uuid,date,text) from public,anon;
grant execute on function public.pcm_create_launch_request(uuid,uuid,date,text) to authenticated;
create or replace function pcm_private.cancel_launch_request(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
 if coalesce(length(btrim(p_reason)),0) not between 1 and 2000 then raise exception 'Informe a justificativa';end if;
 update public.launch_requests set status='cancelled',cancelled_at=now(),cancellation_reason=btrim(p_reason) where id=p_id and status='pending';
 if not found then raise exception 'Solicitação não está pendente';end if;
 insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values,reason) values(auth.uid(),'launch_requests',p_id,'update',jsonb_build_object('status','cancelled'),p_reason);
end $$;
revoke all on function pcm_private.cancel_launch_request(uuid,text) from public,anon;
grant execute on function pcm_private.cancel_launch_request(uuid,text) to authenticated;
create or replace function public.pcm_cancel_launch_request(p_id uuid,p_reason text) returns void language sql security invoker set search_path='' as $$select pcm_private.cancel_launch_request(p_id,p_reason)$$;
revoke all on function public.pcm_cancel_launch_request(uuid,text) from public,anon;
grant execute on function public.pcm_cancel_launch_request(uuid,text) to authenticated;
create or replace function pcm_private.finish_requested(p_request uuid,p_rpc text,p_args jsonb,p_book_signed boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare r public.launch_requests%rowtype; v uuid; wanted uuid; a uuid:=auth.uid(); actual public.visits%rowtype; c uuid; s timestamptz; f timestamptz;
begin
 if not exists(select 1 from public.profiles where id=a and active and role='technician') then raise exception 'Acesso restrito ao técnico destinatário';end if;
 select * into r from public.launch_requests where id=p_request and technician_id=a for update;
 if not found then raise exception 'Pendência: solicitação indisponível para este técnico';end if;
 wanted:=coalesce(p_args->>'v',p_args->>'p_visit')::uuid;
 if r.status='completed' and r.visit_id=wanted then return wanted;end if;
 if r.status<>'pending' then raise exception 'Pendência: solicitação já encerrada ou cancelada. Consulte a gestão.';end if;
 c:=(p_args->>'expected_client')::uuid;
 s:=coalesce(p_args->>'s',p_args->>'p_start')::timestamptz;
 f:=coalesce(p_args->>'f',p_args->>'p_end')::timestamptz;
 if c is distinct from r.client_id or s is null or f is null or r.service_date not between (s at time zone 'America/Sao_Paulo')::date and ((f-interval '1 microsecond') at time zone 'America/Sao_Paulo')::date then raise exception 'Pendência: cliente ou data não corresponde ao aviso. Consulte a gestão para corrigir a solicitação.';end if;
 if exists(select 1 from public.launch_requests where visit_id=wanted and id<>p_request) then raise exception 'Pendência: atendimento já vinculado a outra solicitação';end if;
 v:=public.pcm_finish_documented(p_rpc,p_args,p_book_signed);
 select * into actual from public.visits where id=v and technician_id=a and client_id=r.client_id and status='finalized';
 if not found or v is distinct from wanted or r.service_date not between (actual.started_at at time zone 'America/Sao_Paulo')::date and ((actual.ended_at-interval '1 microsecond') at time zone 'America/Sao_Paulo')::date then raise exception 'Pendência: atendimento não corresponde à solicitação';end if;
 update public.launch_requests set status='completed',visit_id=v,completed_at=now() where id=r.id;
 insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(a,'launch_requests',r.id,'update',jsonb_build_object('status','completed','visit_id',v));
 return v;
end $$;
revoke all on function pcm_private.finish_requested(uuid,text,jsonb,boolean) from public,anon;
grant execute on function pcm_private.finish_requested(uuid,text,jsonb,boolean) to authenticated;
create or replace function public.pcm_finish_requested(p_request uuid,p_rpc text,p_args jsonb,p_book_signed boolean) returns uuid language sql security invoker set search_path='' as $$select pcm_private.finish_requested(p_request,p_rpc,p_args,p_book_signed)$$;
revoke all on function public.pcm_finish_requested(uuid,text,jsonb,boolean) from public,anon;
grant execute on function public.pcm_finish_requested(uuid,text,jsonb,boolean) to authenticated;
notify pgrst,'reload schema';