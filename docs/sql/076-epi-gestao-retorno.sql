-- Desfaz a 076 SOMENTE enquanto não houver dado criado por ela. Com entrega direta, devolução, estoque ou recibo novo, recusa:
-- nesse caso, volte apenas o front-end e mantenha o banco. O bucket pcm-epi (se houver fotos) é removido à mão pelo painel.
-- Publique antes a versão anterior do aplicativo.
begin;
do $$ begin
 if exists(select 1 from public.epi_requests where origin='direct' or status in ('disputed','cancelled') or receipt_hash is not null or stock_tracked
   or item not in ('Óculos','Capacete','Luva','Protetor auricular','Bota','Cinto paraquedista'))
  or exists(select 1 from public.pcm_epi_movements) or exists(select 1 from public.pcm_epi_returns) or exists(select 1 from public.pcm_epi_units)
 then raise exception 'Há dados criados pela 076: o retorno apagaria informação e foi recusado'; end if;
end $$;
drop trigger epi_guard on public.epi_requests;
drop policy pcm_epi_upload on storage.objects;
drop policy pcm_epi_photo_read on storage.objects;
drop function public.pcm_epi_deliver_direct(uuid,uuid,date,jsonb),public.pcm_epi_verify(bigint),public.pcm_epi_dispute(bigint,text),public.pcm_epi_resend(bigint,text),public.pcm_epi_cancel(bigint,text),
 public.pcm_epi_return(uuid,bigint,integer,text,text,text,text),public.pcm_epi_return_confirm(uuid,bigint,integer,text,text,text,text),public.pcm_epi_return_by_manager(uuid,bigint,integer,text,text,text,text),public.pcm_epi_return_reject(bigint,text,text),public.pcm_epi_return_ack(bigint),
 public.pcm_epi_entry(uuid,bigint,integer,text[],text,text,text,text,text),public.pcm_epi_adjust(uuid,bigint,integer,text),public.pcm_epi_move(uuid,bigint,bigint,text,text,integer,text),
 public.pcm_epi_catalog_save(bigint,text,text,boolean,boolean,boolean,boolean,boolean,boolean);
drop function pcm_private.epi_deliver_direct(uuid,uuid,date,jsonb),pcm_private.epi_verify(bigint),pcm_private.epi_dispute(bigint,text),pcm_private.epi_resend(bigint,text),pcm_private.epi_cancel(bigint,text),
 pcm_private.epi_return(uuid,bigint,integer,text,text,text,text),pcm_private.epi_return_confirm(uuid,bigint,integer,text,text,text,text),pcm_private.epi_return_by_manager(uuid,bigint,integer,text,text,text,text),pcm_private.epi_take_back(bigint,integer,text,text,text),pcm_private.epi_return_reject(bigint,text,text),pcm_private.epi_return_ack(bigint),
 pcm_private.epi_entry(uuid,bigint,integer,text[],text,text,text,text,text),pcm_private.epi_adjust(uuid,bigint,integer,text),pcm_private.epi_move(uuid,bigint,bigint,text,text,integer,text),
 pcm_private.epi_catalog_save(bigint,text,text,boolean,boolean,boolean,boolean,boolean,boolean),pcm_private.epi_hand_over(bigint,uuid,date,jsonb,uuid),pcm_private.epi_hash(public.epi_requests),
 pcm_private.epi_log(text,bigint,bigint,bigint,bigint,uuid,text,text,integer,text),pcm_private.epi_balance(bigint,text,integer),pcm_private.epi_once(uuid,text),pcm_private.epi_done(uuid,jsonb),pcm_private.epi_guard();
drop index public.epi_unit_single_holder;
drop index public.epi_requests_profile;
drop index public.epi_one_open_per_item;
alter table public.epi_requests drop constraint epi_state_valid, drop constraint epi_returned_valid, drop constraint epi_requests_status_check, drop constraint epi_item_text;
drop table public.pcm_epi_operations,public.pcm_epi_movements,public.pcm_epi_returns;
drop function pcm_private.epi_history_guard();
alter table public.epi_requests drop column origin,drop column catalog_id,drop column quantity,drop column returned_qty,drop column returnable,drop column description,drop column manufacturer,drop column model,
 drop column size,drop column unit_id,drop column unit_code,drop column reason,drop column note,drop column delivery_date,drop column stock_tracked,drop column batch_key,drop column dispute_reason,
 drop column disputed_at,drop column cancel_reason,drop column cancelled_at,drop column cancelled_by,drop column received_by,drop column receipt_hash;
drop table public.pcm_epi_balances,public.pcm_epi_units,public.pcm_epi_catalog;
alter table public.epi_requests
 add constraint epi_requests_item_check check(item in ('Óculos','Capacete','Luva','Protetor auricular','Bota','Cinto paraquedista')),
 add constraint epi_requests_status_check check(status in ('requested','waiting_stock','delivered','received')),
 add constraint epi_state_valid check (
  (status in ('requested','waiting_stock') and ca is null and delivered_at is null and delivered_by is null and received_at is null and signature_png is null and safety_record_id is null)
  or (status='delivered' and ca is not null and delivered_at is not null and delivered_by is not null and received_at is null and signature_png is null and safety_record_id is null)
  or (status='received' and ca is not null and delivered_at is not null and delivered_by is not null and received_at is not null and received_at>=delivered_at and signature_png is not null and safety_record_id is not null)
 );
create unique index epi_one_open_per_item on public.epi_requests(profile_id,item) where status<>'received';
create or replace function pcm_private.epi_request(p_items text[]) returns integer language plpgsql security definer set search_path='' as $$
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
create or replace function pcm_private.epi_deliver(p_id bigint,p_ca text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); c text:=trim(p_ca);
begin
 if not coalesce(pcm_private.is_admin(),false) then raise exception 'Acesso restrito à gestão'; end if;
 if c is null or c !~ '^[0-9]{1,10}$' or c ~ '^0+$' then raise exception 'Informe o número do CA do EPI'; end if;
 update public.epi_requests r set status='delivered',ca=c,delivered_by=a,delivered_at=now()
 where r.id=p_id and r.status in ('requested','waiting_stock') and exists(select 1 from public.profiles p where p.id=r.profile_id and p.active);
 if not found then raise exception 'Solicitação não está disponível para entrega'; end if;
end $$;
create or replace function pcm_private.epi_receive(p_id bigint,p_signature text) returns bigint language plpgsql security definer set search_path='' as $$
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
drop function pcm_private.epi_admin();
drop function pcm_private.epi_member();
commit;
