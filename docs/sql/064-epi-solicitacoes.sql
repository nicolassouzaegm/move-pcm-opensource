-- 064: Solicitações e recibos de EPI, sem alterar registros históricos.
create table public.epi_requests (
 id bigint generated always as identity primary key,
 profile_id uuid not null references public.profiles(id),
 item text not null check(item in ('Óculos','Capacete','Luva','Protetor auricular','Bota','Cinto paraquedista')),
 status text not null default 'requested' check(status in ('requested','waiting_stock','delivered','received')),
 requested_at timestamptz not null default now(),
 ca text check(ca ~ '^[0-9]{1,10}$' and ca !~ '^0+$'),
 delivered_by uuid references public.profiles(id),
 delivered_at timestamptz,
 received_at timestamptz,
 signature_png text,
 safety_record_id bigint unique references public.safety_records(id),
 constraint epi_state_valid check (
  (status in ('requested','waiting_stock') and ca is null and delivered_at is null and delivered_by is null and received_at is null and signature_png is null and safety_record_id is null)
  or (status='delivered' and ca is not null and delivered_at is not null and delivered_by is not null and received_at is null and signature_png is null and safety_record_id is null)
  or (status='received' and ca is not null and delivered_at is not null and delivered_by is not null and received_at is not null and received_at>=delivered_at and signature_png is not null and safety_record_id is not null)
 )
);
create unique index epi_one_open_per_item on public.epi_requests(profile_id,item) where status<>'received';
create index epi_requests_status on public.epi_requests(status,requested_at);
alter table public.epi_requests enable row level security;
revoke all on public.epi_requests from public,anon,authenticated,service_role;
grant select on public.epi_requests to authenticated;
grant select on public.epi_requests to service_role;
create policy epi_read on public.epi_requests for select to authenticated using (
 (select pcm_private.is_admin()) or (profile_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active))
);

create function pcm_private.epi_request(p_items text[]) returns integer language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); n integer;
begin
 if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito à equipe ativa'; end if;
 if coalesce(cardinality(p_items),0) not between 1 and 6 or exists(select 1 from unnest(p_items) x where x is null or x not in ('Óculos','Capacete','Luva','Protetor auricular','Bota','Cinto paraquedista')) then raise exception 'Selecione EPIs da lista'; end if;
 insert into public.epi_requests(profile_id,item) select a,x from (select distinct unnest(p_items) x) d
 on conflict(profile_id,item) where status<>'received' do nothing;
 get diagnostics n=row_count;
 if n=0 then raise exception 'Os EPIs selecionados já têm solicitações em andamento'; end if;
 return n;
end $$;
create function pcm_private.epi_stock(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão'; end if;
 update public.epi_requests set status='waiting_stock' where id=p_id and status='requested';
 if not found then raise exception 'Solicitação não está aguardando entrega'; end if;
end $$;
create function pcm_private.epi_deliver(p_id bigint,p_ca text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); c text:=trim(p_ca);
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão'; end if;
 if c is null or c !~ '^[0-9]{1,10}$' or c ~ '^0+$' then raise exception 'Informe o número do CA do EPI'; end if;
 update public.epi_requests r set status='delivered',ca=c,delivered_by=a,delivered_at=now()
 where r.id=p_id and r.status in ('requested','waiting_stock') and exists(select 1 from public.profiles p where p.id=r.profile_id and p.active);
 if not found then raise exception 'Solicitação não está disponível para entrega'; end if;
end $$;
create function pcm_private.epi_receive(p_id bigint,p_signature text) returns bigint language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); r public.epi_requests%rowtype; rec bigint; png bytea; ts timestamptz:=now();
begin
 if not exists(select 1 from public.profiles where id=a and active and role in ('admin','technician')) then raise exception 'Acesso restrito à equipe ativa'; end if;
 select * into r from public.epi_requests where id=p_id and profile_id=a and status='delivered' for update;
 if not found then raise exception 'Nenhuma entrega aguardando sua assinatura'; end if;
 if p_signature is null or length(p_signature) not between 100 and 500000 or p_signature !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Assinatura PNG obrigatória'; end if;
 begin png:=decode(substring(p_signature from 23),'base64'); exception when others then raise exception 'Assinatura PNG inválida'; end;
 if length(png)<60 or substring(png from 1 for 8)<>decode('89504e470d0a1a0a','hex') then raise exception 'Assinatura PNG inválida'; end if;
 insert into public.safety_records (profile_id,kind,title,issued_on,reference,note,created_by,acknowledged_at)
 values(a,'epi',r.item,(r.delivered_at at time zone 'America/Sao_Paulo')::date,r.ca,'Recebimento assinado — solicitação EPI #'||r.id,r.delivered_by,ts) returning id into rec;
 update public.epi_requests set status='received',received_at=ts,signature_png=p_signature,safety_record_id=rec where id=r.id;
 return rec;
end $$;
revoke all on function pcm_private.epi_request(text[]),pcm_private.epi_stock(bigint),pcm_private.epi_deliver(bigint,text),pcm_private.epi_receive(bigint,text) from public,anon;
grant execute on function pcm_private.epi_request(text[]),pcm_private.epi_stock(bigint),pcm_private.epi_deliver(bigint,text),pcm_private.epi_receive(bigint,text) to authenticated;
create function public.pcm_epi_request(p_items text[]) returns integer language sql security invoker set search_path='' as $$select pcm_private.epi_request(p_items)$$;
create function public.pcm_epi_stock(p_id bigint) returns void language sql security invoker set search_path='' as $$select pcm_private.epi_stock(p_id)$$;
create function public.pcm_epi_deliver(p_id bigint,p_ca text) returns void language sql security invoker set search_path='' as $$select pcm_private.epi_deliver(p_id,p_ca)$$;
create function public.pcm_epi_receive(p_id bigint,p_signature text) returns bigint language sql security invoker set search_path='' as $$select pcm_private.epi_receive(p_id,p_signature)$$;
revoke all on function public.pcm_epi_request(text[]),public.pcm_epi_stock(bigint),public.pcm_epi_deliver(bigint,text),public.pcm_epi_receive(bigint,text) from public,anon;
grant execute on function public.pcm_epi_request(text[]),public.pcm_epi_stock(bigint),public.pcm_epi_deliver(bigint,text),public.pcm_epi_receive(bigint,text) to authenticated;
