CREATE OR REPLACE FUNCTION pcm_private.create_launch_request(p_technician uuid, p_client uuid, p_date date, p_message text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.clients%rowtype; rid uuid;
begin
 if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão'; end if;
 if p_date is null or p_date>(now() at time zone 'America/Sao_Paulo')::date or coalesce(length(btrim(p_message)),0) not between 1 and 2000 then raise exception 'Informe uma data de serviço já realizado e a mensagem';end if;
 if not exists(select 1 from public.profiles where id=p_technician and active and role in ('admin','technician')) then raise exception 'Técnico indisponível';end if;
 select * into c from public.clients where id=p_client and active;
 if not found then raise exception 'Cliente indisponível';end if;
 if coalesce(c.auvo_id like 'PCM-TEST-%',false) is distinct from (p_technician in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002')) then raise exception 'Não misture operação real e homologação';end if;
 insert into public.launch_requests(technician_id,client_id,client_name,service_date,message,created_by) values(p_technician,p_client,c.name,p_date,btrim(p_message),auth.uid()) returning id into rid;
 insert into public.audit_events(actor_id,entity_type,entity_id,action,new_values) values(auth.uid(),'launch_requests',rid,'insert',jsonb_build_object('technician_id',p_technician,'client_id',p_client,'service_date',p_date));
 return rid;
end $function$
;
CREATE OR REPLACE FUNCTION pcm_private.finish_requested(p_request uuid, p_rpc text, p_args jsonb, p_book_signed boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.launch_requests%rowtype; v uuid; wanted uuid; a uuid:=auth.uid(); actual public.visits%rowtype; c uuid; s timestamptz; f timestamptz;
begin
 if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito ao técnico destinatário';end if;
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
end $function$
;
notify pgrst,'reload schema';