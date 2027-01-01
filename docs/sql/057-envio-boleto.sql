-- 05-3: anotar que o lembrete de um boleto foi copiado ou que o PDF foi para o compartilhamento. Não confirma entrega.
-- Aditiva: uma função. Grava no registro de eventos do Financeiro, que só acrescenta.
-- Retorno: 057-envio-boleto-retorno.sql. Ensaiada em tests/envio-boleto-banco.test.mjs.
create function public.fin_boleto_anotar_envio(p_id uuid, p_tipo text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform fin_privado.exigir();
  if p_tipo is null or p_tipo not in ('lembrete', 'pdf') then raise exception 'Ação desconhecida'; end if;
  if not exists (select 1 from public.fin_boletos where id = p_id) then raise exception 'Boleto não encontrado'; end if;
  perform fin_privado.anotar('boleto_envio', jsonb_build_object('boleto', p_id, 'tipo', p_tipo));
end $$;
revoke all on function public.fin_boleto_anotar_envio(uuid, text) from public, anon;
grant execute on function public.fin_boleto_anotar_envio(uuid, text) to authenticated;
