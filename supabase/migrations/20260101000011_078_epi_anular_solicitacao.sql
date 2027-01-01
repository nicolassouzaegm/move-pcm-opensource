set check_function_bodies=off;
-- 078: a gestão também anula solicitação em aberto (antes só cancelava entrega não assinada). Precisa da 076.
-- Aplicada na produção em 30/12/2026. Retorno: recriar pcm_private.epi_cancel como está na 076.
create or replace function pcm_private.epi_cancel(p_id bigint,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid:=pcm_private.epi_admin(); r public.epi_requests%rowtype; t text:=trim(coalesce(p_reason,'')); entrega boolean;
begin
 select * into r from public.epi_requests where id=p_id and status in ('requested','waiting_stock','delivered','disputed') for update;
 if not found then raise exception 'Só uma solicitação em aberto ou entrega não assinada pode ser cancelada'; end if;
 if length(t) not between 3 and 300 then raise exception 'Informe o motivo do cancelamento'; end if;
 entrega:=r.status in ('delivered','disputed');
 update public.epi_requests set status='cancelled',cancel_reason=t,cancelled_at=now(),cancelled_by=a where id=r.id;
 -- Solicitação não reservou nada: só a entrega devolve peça ou saldo ao estoque.
 if r.unit_id is not null then update public.pcm_epi_units set state='available',holder_id=null,request_id=null where id=r.unit_id;
 elsif entrega and r.stock_tracked then perform pcm_private.epi_balance(r.catalog_id,'available',r.quantity);
 end if;
 perform pcm_private.epi_log('cancelamento',r.catalog_id,r.unit_id,r.id,null,r.profile_id,case when entrega then 'reserved' end,case when entrega and r.stock_tracked then 'available' end,r.quantity,t);
end $$;
