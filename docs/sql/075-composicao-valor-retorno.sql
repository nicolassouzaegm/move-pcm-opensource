-- Desfaz a 075. APAGA as composições, itens e categorias: exporte antes, se precisar.
-- A auditoria (audit_events) e os valores já gravados em pcm_charges permanecem.
-- pcm_price volta à versão da 068.
create or replace function public.pcm_price(v uuid, amount bigint, detail text, editing boolean default false)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform fin_privado.exigir();
 if editing then
  update public.pcm_charges set cents=amount,description=trim(detail) where visit_id=v and batch is null;
 else
  insert into public.pcm_charges(visit_id,day,client_id,description,cents,sent_by)
  select id,(started_at at time zone 'America/Sao_Paulo')::date,client_id,trim(detail),amount,auth.uid()
  from public.visits where id=v and status='finalized' and service_status='completed'
   and technician_id not in ('0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002')
  on conflict do nothing;
 end if;
 if not found then raise exception 'Serviço indisponível, já enviado ou agrupado';end if;
end $$;
drop function public.pcm_composition_document(text[], text);
drop function public.pcm_save_category(uuid, text, boolean);
drop function public.pcm_save_composition(text, int, uuid, jsonb);
drop function public.pcm_composition(text);
drop function pcm_private.composition_snapshot(text);
drop function pcm_private.composition_lock(text);
drop function pcm_private.composition_client(text);
drop table public.pcm_composition_items;
drop table public.pcm_compositions;
drop table public.pcm_value_categories;
