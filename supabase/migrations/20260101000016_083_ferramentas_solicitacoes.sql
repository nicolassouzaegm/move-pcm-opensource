set check_function_bodies=off;
-- Complementa o controle por unidade da migração 079.
alter table public.tool_reports drop constraint tool_reports_kind_check,
 add constraint tool_reports_kind_check check(kind in ('troca','perda','defeito','devolucao'));
alter table public.tool_receipts add column receiver_name text;
create function pcm_private.tool_stamp() returns trigger language plpgsql security definer set search_path='' as $$
begin
 select name into strict new.receiver_name from public.profiles where id=new.profile_id;
 new.received_at:=clock_timestamp();
 return new;
end $$;
create trigger stamp_tool_receipt before insert on public.tool_receipts for each row execute function pcm_private.tool_stamp();

create table public.tool_requests(
 id bigint generated always as identity primary key,
 profile_id uuid not null references public.profiles(id),
 item text not null check(length(trim(item)) between 1 and 120),
 note text not null default '' check(length(note)<=500),
 created_at timestamptz not null default now(),
 status text not null default 'pendente' check(status in ('pendente','entregue','recusada')),
 movement_id bigint unique references public.tool_movements(id),
 reply text check(length(reply)<=500),
 decided_by uuid references public.profiles(id), decided_at timestamptz
);
create unique index tool_requests_open on public.tool_requests(profile_id,lower(item)) where status='pendente';
alter table public.tool_requests enable row level security;
revoke all on public.tool_requests from public,anon,authenticated;
grant select on public.tool_requests to authenticated;
grant select,insert,update,delete on public.tool_requests to service_role;
create policy tool_requests_read on public.tool_requests for select to authenticated using(
 (select pcm_private.is_admin()) or (profile_id=(select auth.uid()) and exists(select from public.profiles where id=(select auth.uid()) and active))
);
create function public.pcm_request_tool(p_item text,p_note text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.profiles where id=auth.uid() and active) then raise exception 'Conta inativa' using errcode='42501'; end if;
 insert into public.tool_requests(profile_id,item,note) values(auth.uid(),trim(p_item),trim(p_note));
exception when unique_violation then raise exception 'Já há uma solicitação aberta para este item';
end $$;
create function public.pcm_decide_tool(p_id bigint,p_tool uuid,p_reply text) returns void language plpgsql security definer set search_path='' as $$
declare r public.tool_requests; m bigint; estado text;
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão' using errcode='42501'; end if;
 select * into r from public.tool_requests where id=p_id and status='pendente' for update;
 if not found then raise exception 'Solicitação já atendida ou indisponível'; end if;
 if p_tool is null then
  if coalesce(trim(p_reply),'')='' then raise exception 'Informe o motivo da recusa'; end if;
 else
  select condition into estado from public.tools where id=p_tool and active and not lost and holder_id is null and team_id is null and condition<>'danificada' for update;
  if not found then raise exception 'Item indisponível para entrega'; end if;
  m:=public.pcm_move_tool(p_tool,'entrega',null,r.profile_id,estado,trim(p_reply));
 end if;
 update public.tool_requests set status=case when m is null then 'recusada' else 'entregue' end, movement_id=m,reply=trim(p_reply),decided_by=auth.uid(),decided_at=now() where id=p_id;
end $$;
revoke all on function public.pcm_request_tool(text,text),public.pcm_decide_tool(bigint,uuid,text),pcm_private.tool_stamp() from public,anon,authenticated;
grant execute on function public.pcm_request_tool(text,text),public.pcm_decide_tool(bigint,uuid,text) to authenticated;
